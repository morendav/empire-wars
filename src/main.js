// Main Interactive Controller & Full-Viewport Map UI Binder for Empire Wars
import {
  FACTIONS,
  MAP_SIZES,
  MAP_DENSITIES,
  MAP_DENSITY_ORDER,
  AI_DIFFICULTIES,
  AI_DIFFICULTY_ORDER,
  AI_PLAYSTYLES,
  AI_PLAYSTYLE_ORDER,
  PROLIFERATION_RATES,
  PROLIFERATION_RATE_ORDER,
  MAX_RESOURCE_CHARGES,
  MAX_REGIMENT_SIZE,
  TERRAIN_TYPES,
  UNIT_TYPES,
  BUILDING_TYPES,
  WALL_SHAPES,
  SAVE_SLOT_COUNT,
  COMBAT_MATCHUPS,
  RESEARCH_BRANCH_ORDER,
  RESEARCH_BRANCHES,
  RESEARCH_TREE,
  RESEARCH_BRANCH_NODES,
  getTerrainSpriteFilename,
  getUnitSpriteFilename,
  getBuildingSpriteFilename
} from './constants.js?v=20261229e';
import {
  createGameState,
  restartGameState,
  getUnitAt,
  getBuildingAt,
  getUnitById,
  getBuildingById,
  getTileCharges,
  getBabyTurnsLeft,
  getEffectiveCost,
  getEffectiveUnitCost,
  getEffectiveBuildingCost,
  getEffectiveUnitStats,
  getEffectiveBuildingStats,
  hasTech,
  getTeamMilitaryArmorTier,
  isUnitUnlockedForTeam,
  getGrandAcademyStatus,
  canResearchTech,
  startResearch,
  canAfford,
  computeVisibility,
  canCombineUnits,
  previewUnitCombine,
  canUnitBoardTransport,
  getReachableTiles,
  getStandingAttackRange,
  getEnemyThreatRange,
  buildPath,
  moveUnit,
  undoUnitMove,
  canAddUnitToRegiment,
  getRegimentReachableTiles,
  executeRegimentMarch,
  undoRegimentMarch,
  waitUnit,
  getWagonDropTiles,
  unloadWagon,
  getAttackTargets,
  findBestMoveAndAttackApproach,
  previewCombat,
  executeCombat,
  getVillagerHarvestOption,
  startVillagerHarvest,
  getBuildableByVillager,
  startVillagerBuild,
  getBuildingRepairCost,
  getRepairableBuildingForVillager,
  startVillagerRepair,
  getWallBlueprintBuildDays,
  isWallBlueprintConnectedToVillager,
  resolveWallBuilderStepBackTile,
  getValidNextWallBlueprintTiles,
  canVillagerStartWallBuilder,
  startVillagerWallBlueprint,
  canPlaceWallAt,
  placeWall,
  flipWallOrientation,
  getWallConnectionMask,
  getGateConversionInfo,
  convertWallToGate,
  convertGateToWall,
  getGateOrientation,
  flipGateOrientation,
  demolishBuilding,
  spawnUnit,
  getDonkeySpawnStatus,
  startDonkeySpawn,
  getMarketRates,
  executeMarketTrade,
  activateCommanderPower,
  getProjectedIncome,
  describeUnitActivity,
  recordTimelineSnapshot,
  serializeGameState,
  deserializeGameState,
  getPopulationStatus,
  getPopulationRoster,
  isMandatorySacrificeActive,
  canEndTurn,
  sacrificeUnit,
  endTurn
} from './engine.js?v=20261231a';
import { runAiTurn } from './ai.js?v=20261231a';
import { VfxManager } from './vfx.js?v=20261229e';
import { BattlefieldRenderer } from './renderer.js?v=20261231a';
import { unitAudio } from './audio.js?v=20261231e';
import { battleTheater } from './battleTheater.js?v=20261231e';

const BUILD_ASSET_VERSION = '20261231e';

/**
 * Self-heals stale mobile browser / CDN cached `index.html` or `styles.css` (GitHub Pages max-age=600)
 * so the clean top banner, Settings page, draggable/resizable Radar, 4-button bottom bar, and fresh CSS always appear immediately.
 */
(function ensureLatestHudDom() {
  const cssLink = document.querySelector('link[rel="stylesheet"][href*="styles.css"]');
  if (cssLink && !cssLink.getAttribute('href').includes(BUILD_ASSET_VERSION)) {
    cssLink.setAttribute('href', `./styles.css?v=${BUILD_ASSET_VERSION}`);
  }

  document.getElementById('tileCoordsLabel')?.remove();
  document.getElementById('battleTheaterHint')?.remove();
  // Remove legacy top-banner Radar button (Radar toggle lives solely in Menu -> Settings)
  document.getElementById('topRadarToggleBtn')?.remove();

  // Upgrade cached minimap header bar: remove X dismiss button, add double-tap resize hint
  const mBar = document.querySelector('#minimapWidget .minimap-bar');
  if (mBar) {
    if (!mBar.id) mBar.id = 'minimapDragBar';
    mBar.title = 'Drag to move · Double-tap to resize';
    const titleEl = mBar.querySelector('.minimap-title');
    if (titleEl && !titleEl.querySelector('.minimap-grip')) {
      titleEl.innerHTML = `<span class="minimap-grip" aria-hidden="true">⠿</span> RADAR`;
    }
    document.getElementById('minimapCollapseBtn')?.remove();
    if (!document.getElementById('minimapSizeHint')) {
      const hint = document.createElement('span');
      hint.id = 'minimapSizeHint';
      hint.className = 'minimap-size-hint';
      hint.setAttribute('aria-hidden', 'true');
      hint.textContent = '⤢';
      mBar.appendChild(hint);
    }
  }

  // Self-heal Menu Drawer button order + Settings modal if cached HTML lacks #settingsModal
  if (!document.getElementById('settingsModal')) {
    const settingsModal = document.createElement('div');
    settingsModal.id = 'settingsModal';
    settingsModal.className = 'modal-backdrop';
    settingsModal.innerHTML = `
      <div class="modal-box setup-modal-box settings-modal-box" role="dialog" aria-labelledby="settingsModalTitle">
        <div class="modal-header-bar">
          <h2 id="settingsModalTitle" class="panel-title" style="font-size:1.1rem;">Settings</h2>
          <button id="closeSettingsModalBtn" type="button" class="btn" style="padding:4px 10px;font-size:0.75rem;">Close</button>
        </div>
        <div class="modal-scroll-body">
          <div class="settings-list">
            <div class="settings-row">
              <div class="settings-row-info">
                <span class="settings-row-title">Radar</span>
                <span class="settings-row-sub">Show floating battlefield minimap (drag bar to move, double-tap bar to resize).</span>
              </div>
              <button id="toggleRadarBtn" type="button" class="pill-switch on" role="switch" aria-checked="true">
                <span class="pill-switch-text">ON</span>
                <span class="pill-switch-knob"></span>
              </button>
            </div>
            <div class="settings-row">
              <div class="settings-row-info">
                <span class="settings-row-title">Fog of War</span>
                <span class="settings-row-sub">Shroud areas outside friendly unit &amp; building sight.</span>
              </div>
              <button id="toggleFogBtn" type="button" class="pill-switch on" role="switch" aria-checked="true">
                <span class="pill-switch-text">ON</span>
                <span class="pill-switch-knob"></span>
              </button>
            </div>
            <div class="settings-row">
              <div class="settings-row-info">
                <span class="settings-row-title">Grid Lines</span>
                <span class="settings-row-sub">Display crisp tile borders across the battlefield.</span>
              </div>
              <button id="toggleGridBtn" type="button" class="pill-switch on" role="switch" aria-checked="true">
                <span class="pill-switch-text">ON</span>
                <span class="pill-switch-knob"></span>
              </button>
            </div>
            <div class="settings-row">
              <div class="settings-row-info">
                <span class="settings-row-title">Sound Effects</span>
                <span class="settings-row-sub">Unit callouts and battlefield audio cues.</span>
              </div>
              <button id="toggleVoicesBtn" type="button" class="pill-switch on" role="switch" aria-checked="true">
                <span class="pill-switch-text">ON</span>
                <span class="pill-switch-knob"></span>
              </button>
            </div>
            <div class="settings-row">
              <div class="settings-row-info">
                <span class="settings-row-title">Battle Animations</span>
                <span class="settings-row-sub">Split-screen combat scenes (tap to skip to counterattack, tap twice to skip all).</span>
              </div>
              <button id="toggleBattleAnimBtn" type="button" class="pill-switch on" role="switch" aria-checked="true">
                <span class="pill-switch-text">ON</span>
                <span class="pill-switch-knob"></span>
              </button>
            </div>
            <div class="settings-row">
              <div class="settings-row-info">
                <span class="settings-row-title">Fit Entire Map</span>
                <span class="settings-row-sub">Reset camera zoom to frame the full theater of war.</span>
              </div>
              <button id="drawerFitMapBtn" type="button" class="btn btn-slate" style="padding:6px 12px;font-size:0.76rem;flex-shrink:0;">
                Fit Map
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
    document.querySelector('#menuDrawer .drawer-toggles')?.remove();
    document.getElementById('drawerFitMapBtn')?.remove();
    document.body.appendChild(settingsModal);

    const btnStack = document.querySelector('#menuDrawer .drawer-btn-stack');
    if (btnStack) {
      let settingsBtn = document.getElementById('openSettingsBtn');
      if (!settingsBtn) {
        settingsBtn = document.createElement('button');
        settingsBtn.id = 'openSettingsBtn';
        settingsBtn.type = 'button';
        settingsBtn.className = 'drawer-action-btn';
        settingsBtn.textContent = 'Settings';
      }
      const saveBtn = document.getElementById('saveLoadBtn');
      const restartBtn = document.getElementById('restartMatchBtn');
      const confirmRow = document.getElementById('restartConfirmRow');
      const newBtn = document.getElementById('newMatchBtn');
      const ledgerBtn = document.getElementById('openWarLedgerBtn');
      const manualBtn = document.getElementById('openReadmeBtn');
      if (manualBtn) manualBtn.textContent = 'Game Manual';
      [saveBtn, restartBtn, confirmRow, newBtn, settingsBtn, ledgerBtn, manualBtn]
        .filter(Boolean)
        .forEach(el => btnStack.appendChild(el));
    }
  } else if (!document.getElementById('toggleBattleAnimBtn')) {
    // Self-heal Battle Animations toggle into cached #settingsModal
    const settingsList = document.querySelector('#settingsModal .settings-list');
    if (settingsList) {
      const row = document.createElement('div');
      row.className = 'settings-row';
      row.innerHTML = `
        <div class="settings-row-info">
          <span class="settings-row-title">Battle Animations</span>
          <span class="settings-row-sub">Split-screen combat scenes (tap to skip to counterattack, tap twice to skip all).</span>
        </div>
        <button id="toggleBattleAnimBtn" type="button" class="pill-switch on" role="switch" aria-checked="true">
          <span class="pill-switch-text">ON</span>
          <span class="pill-switch-knob"></span>
        </button>
      `;
      const voicesRow = document.getElementById('toggleVoicesBtn')?.closest('.settings-row');
      if (voicesRow && voicesRow.parentElement === settingsList) {
        voicesRow.insertAdjacentElement('afterend', row);
      } else {
        settingsList.appendChild(row);
      }
    }
  }

  const bottomActions = document.querySelector('.bottom-actions');
  if (bottomActions) {
    bottomActions.style.display = 'grid';
    bottomActions.style.gridTemplateColumns = 'repeat(4, minmax(0, 1fr))';

    const legacyNextBtn = document.getElementById('nextUnitBtn');
    if (legacyNextBtn && !document.getElementById('nextCivBtn')) {
      const civBtn = document.createElement('button');
      civBtn.id = 'nextCivBtn';
      civBtn.type = 'button';
      civBtn.className = 'btn btn-slate bottom-btn';
      civBtn.title = 'Select and center on the next idle civilian unit';
      civBtn.textContent = 'Next Civilian (2)';

      const milBtn = document.createElement('button');
      milBtn.id = 'nextMilBtn';
      milBtn.type = 'button';
      milBtn.className = 'btn btn-slate bottom-btn';
      milBtn.disabled = true;
      milBtn.title = 'Select and center on the next idle military unit';
      milBtn.textContent = 'Next Military (0)';

      legacyNextBtn.replaceWith(civBtn, milBtn);
    }
  }

  const stageEl = document.getElementById('canvasStage');
  if (stageEl && !document.getElementById('popRosterPopover')) {
    const popMenu = document.createElement('div');
    popMenu.id = 'popRosterPopover';
    popMenu.className = 'pop-roster-popover';
    popMenu.setAttribute('role', 'dialog');
    popMenu.setAttribute('aria-label', 'Army and Population Breakdown');
    popMenu.innerHTML = `
      <div class="pop-roster-header">
        <div class="pop-roster-title-group">
          <span id="popRosterTitle" class="pop-roster-title">Army · 2/5 Pop</span>
          <span class="pop-roster-legend"><span class="legend-idle">Idle</span> : <span class="legend-used">Used</span></span>
        </div>
        <button id="closePopRosterBtn" type="button" class="pop-roster-close" aria-label="Dismiss Population Menu">✕</button>
      </div>
      <div id="popRosterList" class="pop-roster-list"></div>
      <div id="popRosterCaret" class="pop-roster-caret" aria-hidden="true"></div>
    `;
    const capBanner = document.getElementById('popCapBanner');
    if (capBanner) {
      stageEl.insertBefore(popMenu, capBanner);
    } else {
      stageEl.appendChild(popMenu);
    }
  }

  const playstyleCards = document.getElementById('aiPlaystyleCards');
  if (playstyleCards && !document.getElementById('setupEcosystemSection')) {
    const sec = document.createElement('div');
    sec.id = 'setupEcosystemSection';
    sec.innerHTML = `
      <div style="font-size:0.74rem;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-muted);margin-top:12px;">
        6. Natural Proliferation
      </div>
      <div class="density-slider-card" style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:6px;">
        <div>
          <div id="setupExhaustionTitle" style="font-weight:800;font-size:0.83rem;color:var(--text-ivory);">Natural Resources Exhaust &amp; Proliferate</div>
          <div id="setupExhaustionDesc" style="font-size:0.71rem;color:var(--text-sand);margin-top:2px;line-height:1.34;">
            ON: Tiles hold 10 harvests; untouched nature proliferates every 5–10 days (+3 recovery if harvested).
          </div>
        </div>
        <button id="setupExhaustionSwitch" type="button" class="pill-switch on" role="switch" aria-checked="true" style="flex-shrink:0;">
          <span class="pill-switch-text">ON</span>
          <span class="pill-switch-knob"></span>
        </button>
      </div>
    `;
    playstyleCards.insertAdjacentElement('afterend', sec);
  } else {
    const sec = document.getElementById('setupEcosystemSection');
    if (sec) {
      const heading = sec.firstElementChild;
      if (heading && heading.textContent.includes('Natural Resource Exhaustion')) {
        heading.textContent = '6. Natural Proliferation';
      }
      const descEl = document.getElementById('setupExhaustionDesc');
      const titleEl = document.getElementById('setupExhaustionTitle') || descEl?.previousElementSibling;
      if (titleEl) {
        titleEl.textContent = 'Natural Resources Exhaust & Proliferate';
      }
    }
  }

  const ecoSec = document.getElementById('setupEcosystemSection');
  if (ecoSec && !document.getElementById('proliferationSliderWrap')) {
    const sliderWrap = document.createElement('div');
    sliderWrap.id = 'proliferationSliderWrap';
    sliderWrap.className = 'density-slider-card';
    sliderWrap.style.marginTop = '8px';
    sliderWrap.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
        <span id="proliferationLabelText" style="font-weight:800;font-size:0.84rem;color:var(--accent-gold-bright);">Medium Proliferation</span>
        <span id="proliferationReadout" style="font-size:0.73rem;color:var(--text-sand);">45% sprout · 1.30× cap</span>
      </div>
      <input id="proliferationSlider" class="density-range" type="range" min="0" max="2" step="1" value="1" aria-label="Natural Proliferation Rate" />
      <div class="density-ticks">
        <span>Low</span>
        <span>Medium</span>
        <span>High</span>
      </div>
    `;
    ecoSec.appendChild(sliderWrap);
  }

  // Remove redundant Fog & Proliferate footer checkboxes from New Campaign modal (Fog defaults ON & lives in Settings)
  document.getElementById('setupFogCheckbox')?.closest('label')?.remove();
  document.getElementById('setupExhaustionFooterLabel')?.remove();
  document.getElementById('setupExhaustionCheckbox')?.closest('label')?.remove();

  // DEC-037: Self-heal Undo button inside #unitQuickPill if cached HTML lacks it
  const waitPillBtn = document.getElementById('quickPillWaitBtn');
  if (waitPillBtn && !document.getElementById('quickPillUndoBtn')) {
    const undoBtn = document.createElement('button');
    undoBtn.id = 'quickPillUndoBtn';
    undoBtn.type = 'button';
    undoBtn.className = 'quick-pill-btn';
    undoBtn.style.display = 'none';
    undoBtn.textContent = '↩️ Undo';
    waitPillBtn.parentNode?.insertBefore(undoBtn, waitPillBtn);
  }
  // DEC-039: Self-heal Group button inside #unitQuickPill if cached HTML lacks it
  const bldgPillBtn = document.getElementById('quickPillBldgBtn');
  if (bldgPillBtn && !document.getElementById('quickPillGroupBtn')) {
    const grpBtn = document.createElement('button');
    grpBtn.id = 'quickPillGroupBtn';
    grpBtn.type = 'button';
    grpBtn.className = 'quick-pill-btn';
    grpBtn.style.display = 'none';
    grpBtn.textContent = '⚔️ Group';
    bldgPillBtn.parentNode?.insertBefore(grpBtn, bldgPillBtn);
  }
  // Ensure Group & Undo buttons match the readable dark slate Wait button style even on cached HTML
  for (const btnId of ['quickPillGroupBtn', 'quickPillUndoBtn']) {
    const bEl = document.getElementById(btnId);
    if (bEl) {
      bEl.style.color = '';
      bEl.style.borderColor = '';
      bEl.style.background = '';
    }
  }
  // DEC-040: Self-heal Villager Wall Blueprint controls inside #wallPaintBanner if cached HTML lacks them
  const wallBannerEl = document.getElementById('wallPaintBanner');
  if (wallBannerEl && !document.getElementById('confirmWallBlueprintBtn')) {
    const exitBtn = document.getElementById('exitWallPaintBtn');
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;align-items:center;gap:5px;flex-shrink:0;';
    wrap.innerHTML = `
      <button id="undoWallBlueprintBtn" type="button" class="btn btn-slate" style="padding:3px 8px;font-size:0.74rem;display:none;" title="Remove last wall tile">↩️</button>
      <button id="confirmWallBlueprintBtn" type="button" class="btn btn-emerald" style="padding:3px 10px;font-size:0.74rem;" disabled>✓ Build</button>
    `;
    if (exitBtn) {
      exitBtn.className = 'btn btn-danger';
      exitBtn.style.cssText = 'padding:3px 9px;font-size:0.74rem;';
      exitBtn.textContent = '✕ Cancel';
      wallBannerEl.insertBefore(wrap, exitBtn);
      wrap.appendChild(exitBtn);
    } else {
      wallBannerEl.appendChild(wrap);
    }
  }
  // Always place Scrolls chip directly to the left of Pop ratio chip and ensure unlock hint popover exists
  const popChipNode = document.getElementById('popChip');
  const acChipNode = document.getElementById('academyHudChip');
  if (popChipNode && acChipNode && acChipNode.nextElementSibling !== popChipNode) {
    popChipNode.parentNode?.insertBefore(acChipNode, popChipNode);
  }
  if (acChipNode) {
    acChipNode.style.display = '';
  }
  if (stageEl && !document.getElementById('scrollsHintPopover')) {
    const hintPop = document.createElement('div');
    hintPop.id = 'scrollsHintPopover';
    hintPop.className = 'pop-roster-popover scrolls-hint-popover';
    hintPop.setAttribute('role', 'dialog');
    hintPop.setAttribute('aria-label', 'Research Scrolls Unlock Info');
    hintPop.innerHTML = `
      <div class="pop-roster-header">
        <div class="pop-roster-title-group">
          <span class="pop-roster-title">📜 Research Scrolls</span>
        </div>
        <button id="closeScrollsHintBtn" type="button" class="pop-roster-close" aria-label="Dismiss Scrolls Info">✕</button>
      </div>
      <div id="scrollsHintBody" class="scrolls-hint-body">
        Build a <strong>Grand Academy</strong> (<code>5🪵 4🪙</code>) with a Villager to unlock Scrolls. Spend Scrolls to research <strong>Economy</strong>, <strong>Military</strong>, and <strong>Science</strong> upgrades and unlock advanced units.
      </div>
      <div id="scrollsHintCaret" class="pop-roster-caret" aria-hidden="true"></div>
    `;
    const capBanner = document.getElementById('popCapBanner');
    if (capBanner) {
      stageEl.insertBefore(hintPop, capBanner);
    } else {
      stageEl.appendChild(hintPop);
    }
  }
  // DEC-044: Self-heal ⓘ info button, pinned Undo/Wait popover footer, and floating unit info popover
  const tilePop = document.getElementById('tilePopover');
  if (tilePop) {
    const topCtrls = tilePop.querySelector('.popover-top-controls');
    const closeBtn = document.getElementById('closePopoverBtn');
    if (topCtrls && !document.getElementById('unitInfoToggleBtn')) {
      const infoBtn = document.createElement('button');
      infoBtn.id = 'unitInfoToggleBtn';
      infoBtn.type = 'button';
      infoBtn.className = 'popover-info-btn';
      infoBtn.style.display = 'none';
      infoBtn.title = 'Unit Stats & Sacrifice';
      infoBtn.setAttribute('aria-label', 'Unit Info');
      infoBtn.setAttribute('aria-expanded', 'false');
      infoBtn.textContent = 'ⓘ';
      if (closeBtn && closeBtn.parentNode === topCtrls) {
        topCtrls.insertBefore(infoBtn, closeBtn);
      } else {
        topCtrls.appendChild(infoBtn);
      }
    }
    if (!document.getElementById('popoverFooter')) {
      const foot = document.createElement('div');
      foot.id = 'popoverFooter';
      foot.className = 'popover-footer';
      tilePop.appendChild(foot);
    }
  }
  if (stageEl && !document.getElementById('unitInfoPopover')) {
    const uInfo = document.createElement('div');
    uInfo.id = 'unitInfoPopover';
    uInfo.className = 'unit-info-popover';
    uInfo.setAttribute('role', 'dialog');
    uInfo.setAttribute('aria-label', 'Unit Details and Sacrifice');
    uInfo.innerHTML = `
      <div class="unit-info-header">
        <span id="unitInfoTitle" class="unit-info-title">Unit Details</span>
        <button id="closeUnitInfoBtn" type="button" class="popover-close-btn" aria-label="Close Unit Info">✕</button>
      </div>
      <div id="unitInfoBody" class="unit-info-body"></div>
    `;
    if (tilePop && tilePop.nextSibling) {
      stageEl.insertBefore(uInfo, tilePop.nextSibling);
    } else {
      stageEl.appendChild(uInfo);
    }
  }
})();

const canvasStage = document.getElementById('canvasStage');
const canvas = document.getElementById('battleCanvas');

const minimapWidgetEl = document.getElementById('minimapWidget');
const minimapDragBarEl = document.getElementById('minimapDragBar') || document.querySelector('#minimapWidget .minimap-bar');
const minimapCanvasEl = document.getElementById('minimapCanvas');
const minimapSizeHintEl = document.getElementById('minimapSizeHint');

const movePopupEl = document.getElementById('moveConfirmPopup');
const confirmMoveBtn = document.getElementById('confirmMoveBtn');
const cancelMoveBtn = document.getElementById('cancelMoveBtn');

const attackPopupEl = document.getElementById('attackConfirmPopup');
const confirmAttackBtn = document.getElementById('confirmAttackBtn');
const cancelAttackBtn = document.getElementById('cancelAttackBtn');

const sacrificePopupEl = document.getElementById('sacrificeConfirmPopup');
const confirmMapSacrificeBtn = document.getElementById('confirmMapSacrificeBtn');
const cancelMapSacrificeBtn = document.getElementById('cancelMapSacrificeBtn');

const unitQuickPillEl = document.getElementById('unitQuickPill');
const quickPillThumbEl = document.getElementById('quickPillThumb');
const quickPillTitleEl = document.getElementById('quickPillTitle');
const quickPillSubEl = document.getElementById('quickPillSub');
const quickPillGroupBtn = document.getElementById('quickPillGroupBtn');
const quickPillBldgBtn = document.getElementById('quickPillBldgBtn');
const quickPillUndoBtn = document.getElementById('quickPillUndoBtn');
const quickPillWaitBtn = document.getElementById('quickPillWaitBtn');
const quickPillActionsBtn = document.getElementById('quickPillActionsBtn');
const quickPillCloseBtn = document.getElementById('quickPillCloseBtn');

const tilePopoverEl = document.getElementById('tilePopover');
const popoverTabsEl = document.getElementById('popoverTabs');
const popoverHeaderEl = document.getElementById('popoverHeader');
const popoverScrollBodyEl = document.getElementById('popoverScrollBody');
const popoverFooterEl = document.getElementById('popoverFooter');
const collapsePopoverToMapBtn = document.getElementById('collapsePopoverToMapBtn');
const unitInfoToggleBtn = document.getElementById('unitInfoToggleBtn');
const closePopoverBtn = document.getElementById('closePopoverBtn');

const unitInfoPopoverEl = document.getElementById('unitInfoPopover');
const unitInfoTitleEl = document.getElementById('unitInfoTitle');
const unitInfoBodyEl = document.getElementById('unitInfoBody');
const closeUnitInfoBtn = document.getElementById('closeUnitInfoBtn');

const popChipBtnEl = document.getElementById('popChip');
const popRosterPopoverEl = document.getElementById('popRosterPopover');
const popRosterTitleEl = document.getElementById('popRosterTitle');
const popRosterListEl = document.getElementById('popRosterList');
const popRosterCaretEl = document.getElementById('popRosterCaret');
const closePopRosterBtn = document.getElementById('closePopRosterBtn');

const scrollsHintPopoverEl = document.getElementById('scrollsHintPopover');
const scrollsHintCaretEl = document.getElementById('scrollsHintCaret');
const closeScrollsHintBtn = document.getElementById('closeScrollsHintBtn');

const menuDrawerEl = document.getElementById('menuDrawer');
const menuDrawerBackdropEl = document.getElementById('menuDrawerBackdrop');
const menuToggleBtn = document.getElementById('menuToggleBtn');
const restartMatchBtn = document.getElementById('restartMatchBtn');
const restartConfirmRow = document.getElementById('restartConfirmRow');

const zoomReadoutEl = document.getElementById('zoomReadout');

const vfx = new VfxManager();
const renderer = new BattlefieldRenderer(canvas, vfx);

let state = null;
let chosenPlayerFaction = 'egyptians';
let chosenMapSize = 'medium';       // Default Medium (20×20)
let chosenMapDensity = 'medium';    // Default Medium density
let chosenAiDifficulty = 'skirmish'; // Skirmish (default) | Veteran | Emperor
let chosenAiPlaystyle = 'balanced'; // Balanced | Aggressive | Defensive
let chosenResourceExhaustion = true; // Default ON: 10-harvest exhaustion & 5+5 day baby regrowth
let chosenProliferationRate = 'medium'; // Low | Medium (default) | High
let showRadar = true;
let minimapExpanded = false; // Double-tap top bar toggles compact <-> expanded
let minimapCustomPos = null; // { left, top } once user drags Radar anywhere on screen
let aiPlaybackRunning = false;
let turnBannerTimer = null;

const uiState = {
  selectedTile: { x: 2, y: 12 },
  selectedUnitId: null,
  selectedTowerId: null,
  standingRangePreview: null,
  threatPreview: null,
  reachable: null,
  pendingMove: null,
  pendingAttack: null,
  undoableMove: null, // DEC-037: { unitId, fromX, fromY, wasHarvesting, revealedNewEnemy }
  regimentMode: false, // DEC-039: Multi-unit selection & elastic march
  regimentUnitIds: [],
  regimentReachable: null,
  pendingRegimentMarch: null,
  regimentQueue: [],
  regimentQueueTotal: 0,
  undoableRegimentMarch: null, // { undoRecords, revealedNewEnemy }
  attackTargets: [],
  hoverTile: null,
  hoverForecast: null,
  wallBuildMode: false,
  wallBuilderUnitId: null,
  wallBlueprintTiles: [],
  wallStepBackPreview: null,
  wallValidTiles: null,
  pendingUnloadIdx: null,
  wagonDropTiles: [],
  confirmingSacrificeUnitId: null,
  confirmingDemolishBuildingId: null,
  mapSacrificeUnitId: null,
  popoverOpen: false,
  popoverTab: 'unit', // 'unit' | 'building'
  unitInfoOpen: false,
  _lastPopoverKey: null,
  popRosterOpen: false,
  scrollsHintOpen: false
};

const logs = [];

function addLog(msg) {
  logs.unshift(msg);
  if (logs.length > 28) logs.pop();
  const el = document.getElementById('battleLog');
  if (el) {
    el.innerHTML = logs.map(line => `<div>• ${escapeHtml(line)}</div>`).join('');
  }
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function openMenuDrawer() {
  uiState.popoverOpen = false;
  uiState.unitInfoOpen = false;
  uiState.popRosterOpen = false;
  uiState.scrollsHintOpen = false;
  syncTilePopoverPosition();
  syncPopRosterPosition();
  syncScrollsHintPosition();
  restartConfirmRow?.classList.remove('open');
  restartMatchBtn.style.display = '';
  menuDrawerEl?.classList.add('open');
  menuDrawerBackdropEl?.classList.add('open');
  menuToggleBtn?.setAttribute('aria-expanded', 'true');
}

function closeMenuDrawer() {
  restartConfirmRow?.classList.remove('open');
  if (restartMatchBtn) restartMatchBtn.style.display = '';
  menuDrawerEl?.classList.remove('open');
  menuDrawerBackdropEl?.classList.remove('open');
  menuToggleBtn?.setAttribute('aria-expanded', 'false');
}

function syncSwitchUI(btn, isOn) {
  if (!btn) return;
  btn.classList.toggle('on', isOn);
  btn.setAttribute('aria-checked', isOn ? 'true' : 'false');
  const txt = btn.querySelector('.pill-switch-text');
  if (txt) txt.textContent = isOn ? 'ON' : 'OFF';
}

function showTurnBanner(turnNum) {
  const banner = document.getElementById('turnBanner');
  const title = document.getElementById('turnBannerTitle');
  const sub = document.getElementById('turnBannerSub');
  if (!banner || !title) return;
  title.textContent = `Turn ${turnNum}`;
  if (sub && state) {
    sub.textContent = `${FACTIONS[state.players[1].faction].name} · Your Turn`;
  }
  banner.classList.remove('show');
  void banner.offsetWidth;
  banner.classList.add('show');
  if (turnBannerTimer) clearTimeout(turnBannerTimer);
  turnBannerTimer = setTimeout(() => {
    banner.classList.remove('show');
  }, 1500);
}

function getAvailablePlayerUnits(category = 'all') {
  if (!state) return [];
  const matchesCategory = u => {
    if (UNIT_TYPES[u.type]?.automated) return false;
    const isCiv = UNIT_TYPES[u.type]?.unitClass === 'civilian';
    if (category === 'civilian') return isCiv;
    if (category === 'military') return !isCiv;
    return true;
  };
  return state.units.filter(
    u => u.team === 1 && !u.moved && !u.acted && !u.buildingTargetId && !u.harvesting && matchesCategory(u)
  );
}

function spawnMarketGainFloater(anchorRect, resourceKey) {
  const spriteMap = {
    meat: 'icon_resource_meat.png',
    wood: 'icon_resource_wood.png',
    coin: 'icon_resource_coin.png'
  };
  const sprite = spriteMap[resourceKey] || 'icon_resource_coin.png';
  const el = document.createElement('div');
  el.className = 'market-gain-floater';
  el.style.left = `${Math.round(anchorRect.left + anchorRect.width * 0.68)}px`;
  el.style.top = `${Math.round(anchorRect.top + 4)}px`;
  el.innerHTML = `<span>+</span><img src="./assets/sprites/${sprite}" alt="${escapeHtml(resourceKey)}" />`;
  document.body.appendChild(el);
  el.addEventListener('animationend', () => el.remove(), { once: true });
  setTimeout(() => {
    if (el.parentNode) el.remove();
  }, 1000);
}

function updateZoomReadout() {
  if (zoomReadoutEl) {
    zoomReadoutEl.textContent = `${renderer.camera.zoom.toFixed(1)}×`;
  }
}

function positionFloatingTilePopup(popupEl, gx, gy, halfPopupW = 92) {
  if (!popupEl || !state) return;
  const pos = renderer.gridToCanvasCss(gx, gy);
  if (pos.canvasWidth <= 0 || pos.canvasHeight <= 0) return;

  const actualHalfW = Math.max(halfPopupW, (popupEl.offsetWidth || halfPopupW * 2) / 2 + 6);
  const clampedX = Math.min(
    Math.max(actualHalfW, pos.x),
    Math.max(actualHalfW, pos.canvasWidth - actualHalfW)
  );
  let anchorY = pos.y - pos.tileCss * 0.55;
  if (anchorY < 50) {
    anchorY = Math.min(pos.canvasHeight - 54, pos.y + pos.tileCss * 0.55 + 44);
  }
  popupEl.style.left = `${Math.round(clampedX)}px`;
  popupEl.style.top = `${Math.round(anchorY)}px`;
  popupEl.classList.add('open');
}

function syncSacrificePopupPosition() {
  if (!sacrificePopupEl) return;
  if (!state || !uiState.mapSacrificeUnitId || !isMandatorySacrificeActive(state, 1)) {
    sacrificePopupEl.classList.remove('open');
    return;
  }
  const u = getUnitById(state, uiState.mapSacrificeUnitId);
  if (!u || u.team !== 1) {
    sacrificePopupEl.classList.remove('open');
    return;
  }
  positionFloatingTilePopup(sacrificePopupEl, u.x, u.y, 92);
}

function syncAttackPopupPosition() {
  if (!attackPopupEl) return;
  if (!state || !uiState.pendingAttack) {
    attackPopupEl.classList.remove('open');
    return;
  }
  const pa = uiState.pendingAttack;
  const halfW = pa.moveToX !== undefined ? 136 : 110;
  positionFloatingTilePopup(attackPopupEl, pa.targetX, pa.targetY, halfW);
}

/**
 * Quadrant-smart edge-aware placement for #tilePopover inside the playable map stage (#canvasStage).
 * Opens right of left-edge tiles, left of right-edge tiles, downward near the top edge, and upward near the bottom edge.
 */
function syncTilePopoverPosition() {
  if (!tilePopoverEl || !canvasStage) return;
  const shouldShow =
    Boolean(state) &&
    uiState.popoverOpen &&
    !aiPlaybackRunning &&
    !state.winner &&
    !uiState.wallBuildMode &&
    !uiState.regimentMode &&
    !uiState.pendingRegimentMarch &&
    !uiState.pendingMove &&
    !uiState.pendingAttack &&
    uiState.pendingUnloadIdx === null &&
    !uiState.mapSacrificeUnitId;

  if (!shouldShow) {
    tilePopoverEl.classList.remove('open');
    if (unitInfoPopoverEl) unitInfoPopoverEl.classList.remove('open');
    if (unitInfoToggleBtn) {
      unitInfoToggleBtn.classList.remove('active');
      unitInfoToggleBtn.setAttribute('aria-expanded', 'false');
    }
    return;
  }

  tilePopoverEl.classList.add('open');

  const stageW = canvasStage.clientWidth;
  const stageH = canvasStage.clientHeight;
  if (stageW <= 0 || stageH <= 0) return;

  const { x, y } = uiState.selectedTile;
  const pos = renderer.gridToCanvasCss(x, y);
  const popW = tilePopoverEl.offsetWidth || 300;
  const popH = tilePopoverEl.offsetHeight || 220;
  const pad = 8;
  const gap = Math.max(10, pos.tileCss * 0.62);

  const roomRight = stageW - pad - (pos.x + gap);
  const roomLeft = pos.x - gap - pad;

  // Prefer opening on the side opposite any red attack targets so enemies on the map stay visible
  let targetBiasX = 0;
  let targetBiasY = 0;
  if (uiState.attackTargets && uiState.attackTargets.length > 0) {
    for (const t of uiState.attackTargets) {
      const tPos = renderer.gridToCanvasCss(t.x, t.y);
      targetBiasX += tPos.x - pos.x;
      targetBiasY += tPos.y - pos.y;
    }
    targetBiasX /= uiState.attackTargets.length;
    targetBiasY /= uiState.attackTargets.length;
  }

  const preferLeft =
    targetBiasX > 6 ? true : targetBiasX < -6 ? false : pos.x > stageW * 0.5;

  let left;
  if (!preferLeft) {
    if (roomRight >= popW) {
      left = pos.x + gap;
    } else if (roomLeft >= popW) {
      left = pos.x - gap - popW;
    } else {
      left = stageW - popW - pad;
    }
  } else {
    if (roomLeft >= popW) {
      left = pos.x - gap - popW;
    } else if (roomRight >= popW) {
      left = pos.x + gap;
    } else {
      left = pad;
    }
  }
  left = Math.max(pad, Math.min(Math.max(pad, stageW - popW - pad), left));

  const overlapsTileX =
    left < pos.x + pos.tileCss * 0.48 && left + popW > pos.x - pos.tileCss * 0.48;

  let top;
  if (overlapsTileX) {
    // Narrow mobile screen where card width spans center: avoid covering targets above/below when room permits
    const roomBelow = stageH - pad - (pos.y + gap);
    const roomAbove = pos.y - gap - pad;
    if (targetBiasY > 6 && roomAbove >= popH) {
      top = pos.y - gap - popH;
    } else if (targetBiasY < -6 && roomBelow >= popH) {
      top = pos.y + gap;
    } else if (pos.y < stageH * 0.48) {
      top = pos.y + gap;
    } else {
      top = pos.y - gap - popH;
    }
  } else if (pos.y < stageH * 0.32) {
    // Near Top Banner -> open downward
    top = pos.y - pos.tileCss * 0.45;
  } else if (pos.y > stageH * 0.68) {
    // Near Bottom Banner -> open upward
    top = pos.y + pos.tileCss * 0.55 - popH;
  } else {
    top = pos.y - popH * 0.42;
  }
  top = Math.max(pad, Math.min(Math.max(pad, stageH - popH - pad), top));

  tilePopoverEl.style.left = `${Math.round(left)}px`;
  tilePopoverEl.style.top = `${Math.round(top)}px`;

  syncUnitInfoPopoverPosition(left, top, popW, popH);
}

function syncUnitInfoPopoverPosition(popLeft = null, popTop = null, popW = null, popH = null) {
  if (!unitInfoPopoverEl || !canvasStage) return;
  const isOpen = Boolean(
    uiState.unitInfoOpen &&
      uiState.popoverOpen &&
      uiState.popoverTab === 'unit' &&
      tilePopoverEl?.classList.contains('open')
  );
  if (unitInfoToggleBtn) {
    unitInfoToggleBtn.classList.toggle('active', isOpen);
    unitInfoToggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  }
  if (!isOpen) {
    unitInfoPopoverEl.classList.remove('open');
    return;
  }

  unitInfoPopoverEl.classList.add('open');

  const stageW = canvasStage.clientWidth;
  const stageH = canvasStage.clientHeight;
  if (stageW <= 0 || stageH <= 0) return;

  const pLeft = popLeft !== null ? popLeft : parseFloat(tilePopoverEl.style.left) || 12;
  const pTop = popTop !== null ? popTop : parseFloat(tilePopoverEl.style.top) || 12;
  const pW = popW !== null ? popW : tilePopoverEl.offsetWidth || 300;

  const infoW = unitInfoPopoverEl.offsetWidth || 280;
  const infoH = unitInfoPopoverEl.offsetHeight || 190;
  const pad = 8;
  const gap = 8;

  let left;
  let top = pTop;
  const spaceRight = stageW - pad - (pLeft + pW + gap);
  const spaceLeft = pLeft - gap - pad;

  if (spaceRight >= infoW) {
    left = pLeft + pW + gap;
  } else if (spaceLeft >= infoW) {
    left = pLeft - gap - infoW;
  } else {
    // Narrow mobile screen: float cleanly aligned over the upper Action Card with full margin inside stage
    left = pLeft + (pW - infoW) * 0.5;
    top = pTop + 34;
  }

  left = Math.max(pad, Math.min(Math.max(pad, stageW - infoW - pad), left));
  top = Math.max(pad, Math.min(Math.max(pad, stageH - infoH - pad), top));

  unitInfoPopoverEl.style.left = `${Math.round(left)}px`;
  unitInfoPopoverEl.style.top = `${Math.round(top)}px`;
}

function syncUnitQuickPillPosition() {
  if (!unitQuickPillEl || !canvasStage) return;
  const activeUnit =
    state && uiState.selectedUnitId ? getUnitById(state, uiState.selectedUnitId) : null;
  const activeTower =
    state && !activeUnit && uiState.selectedTowerId
      ? getBuildingById(state, uiState.selectedTowerId)
      : null;
  const threat = state ? uiState.threatPreview : null;
  const inRegimentMode = Boolean(state && uiState.regimentMode && uiState.regimentUnitIds.length > 0);
  const showPostMarchUndoBanner = Boolean(
    state &&
      !inRegimentMode &&
      uiState.regimentQueue.length === 0 &&
      uiState.undoableRegimentMarch &&
      !uiState.undoableRegimentMarch.revealedNewEnemy &&
      !activeUnit &&
      !activeTower &&
      !threat
  );
  const hasMapSelection = Boolean(
    inRegimentMode ||
      showPostMarchUndoBanner ||
      (activeUnit && activeUnit.team === 1 && !activeUnit.acted) ||
      (activeTower && (uiState.attackTargets.length > 0 || uiState.standingRangePreview)) ||
      threat
  );

  const shouldShow =
    Boolean(state) &&
    hasMapSelection &&
    !uiState.popoverOpen &&
    !aiPlaybackRunning &&
    !state.winner &&
    !uiState.wallBuildMode &&
    !uiState.pendingMove &&
    !uiState.pendingRegimentMarch &&
    !uiState.pendingAttack &&
    uiState.pendingUnloadIdx === null &&
    !uiState.mapSacrificeUnitId;

  if (!shouldShow) {
    unitQuickPillEl.classList.remove('open', 'threat-mode');
    minimapWidgetEl?.classList.remove('shifted-down');
    return;
  }

  unitQuickPillEl.classList.add('open');
  unitQuickPillEl.classList.toggle('threat-mode', Boolean(threat || uiState.standingRangePreview));

  const stageH = canvasStage.clientHeight;
  if (stageH <= 0) return;

  const regAnchor =
    inRegimentMode && uiState.regimentUnitIds.length > 0
      ? getUnitById(state, uiState.regimentUnitIds[0])
      : null;
  const entity = regAnchor || activeUnit || activeTower || threat || uiState.selectedTile;
  const anchorPos = renderer.gridToCanvasCss(entity.x, entity.y);
  const halfTile = anchorPos.tileCss * 0.5;

  let minDiamondY = anchorPos.y - halfTile;
  let maxDiamondY = anchorPos.y + halfTile;

  if (inRegimentMode && uiState.regimentReachable && uiState.regimentReachable.validRallyTiles) {
    for (const key of uiState.regimentReachable.validRallyTiles) {
      const [gxStr, gyStr] = key.split(',');
      const p = renderer.gridToCanvasCss(Number(gxStr), Number(gyStr));
      minDiamondY = Math.min(minDiamondY, p.y - halfTile);
      maxDiamondY = Math.max(maxDiamondY, p.y + halfTile);
    }
  } else if (uiState.reachable && uiState.reachable.stoppable && !uiState.standingRangePreview) {
    for (const key of uiState.reachable.stoppable) {
      const [gxStr, gyStr] = key.split(',');
      const p = renderer.gridToCanvasCss(Number(gxStr), Number(gyStr));
      minDiamondY = Math.min(minDiamondY, p.y - halfTile);
      maxDiamondY = Math.max(maxDiamondY, p.y + halfTile);
    }
  }
  if (uiState.standingRangePreview && uiState.standingRangePreview.rangeTiles) {
    for (const key of uiState.standingRangePreview.rangeTiles) {
      const [gxStr, gyStr] = key.split(',');
      const p = renderer.gridToCanvasCss(Number(gxStr), Number(gyStr));
      minDiamondY = Math.min(minDiamondY, p.y - halfTile);
      maxDiamondY = Math.max(maxDiamondY, p.y + halfTile);
    }
  }
  if (uiState.attackTargets && uiState.attackTargets.length > 0) {
    for (const t of uiState.attackTargets) {
      const p = renderer.gridToCanvasCss(t.x, t.y);
      minDiamondY = Math.min(minDiamondY, p.y - halfTile);
      maxDiamondY = Math.max(maxDiamondY, p.y + halfTile);
    }
  }
  if (threat) {
    for (const setObj of [threat.moveTiles, threat.attackTiles]) {
      if (!setObj) continue;
      for (const key of setObj) {
        const [gxStr, gyStr] = key.split(',');
        const p = renderer.gridToCanvasCss(Number(gxStr), Number(gyStr));
        minDiamondY = Math.min(minDiamondY, p.y - halfTile);
        maxDiamondY = Math.max(maxDiamondY, p.y + halfTile);
      }
    }
  }

  const popBannerEl = document.getElementById('popCapBanner');
  const popBannerOpen = Boolean(popBannerEl && popBannerEl.classList.contains('open'));
  const bottomInset = popBannerOpen ? 48 : 0;

  const topClearance = minDiamondY - 8;
  const bottomClearance = stageH - bottomInset - maxDiamondY - 8;

  let dockTop;
  if (Math.abs(topClearance - bottomClearance) > 14) {
    dockTop = topClearance > bottomClearance;
  } else {
    dockTop = anchorPos.y >= (stageH - bottomInset) * 0.5;
  }

  if (dockTop) {
    unitQuickPillEl.classList.add('dock-top');
    unitQuickPillEl.classList.remove('dock-bottom');
    unitQuickPillEl.style.top = '8px';
    unitQuickPillEl.style.bottom = 'auto';
    // Shift default top-left minimap down on narrow viewports unless user dragged Radar elsewhere
    if (!minimapCustomPos) {
      const stageW = canvasStage.clientWidth;
      const pillW = unitQuickPillEl.offsetWidth || 360;
      const pillLeft = (stageW - pillW) / 2;
      minimapWidgetEl?.classList.toggle('shifted-down', pillLeft < 132);
    } else {
      minimapWidgetEl?.classList.remove('shifted-down');
    }
  } else {
    unitQuickPillEl.classList.add('dock-bottom');
    unitQuickPillEl.classList.remove('dock-top');
    unitQuickPillEl.style.bottom = `${8 + bottomInset}px`;
    unitQuickPillEl.style.top = 'auto';
    minimapWidgetEl?.classList.remove('shifted-down');
  }
}

function syncPopRosterPosition() {
  if (!popRosterPopoverEl) return;
  const isOpen = Boolean(state && uiState.popRosterOpen && !state.winner);
  popRosterPopoverEl.classList.toggle('open', isOpen);
  if (popChipBtnEl) {
    popChipBtnEl.classList.toggle('active', isOpen);
    popChipBtnEl.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  }
  if (!isOpen || !canvasStage) return;

  const popBannerEl = document.getElementById('popCapBanner');
  const popBannerOpen = Boolean(popBannerEl && popBannerEl.classList.contains('open'));
  popRosterPopoverEl.style.bottom = popBannerOpen ? '54px' : '10px';

  const stageRect = canvasStage.getBoundingClientRect();
  const stageW = stageRect.width || canvasStage.clientWidth || 360;
  const cardW = popRosterPopoverEl.offsetWidth || Math.min(344, stageW - 16);

  let chipCenterX = stageW * 0.5;
  if (popChipBtnEl) {
    const chipRect = popChipBtnEl.getBoundingClientRect();
    if (chipRect.width > 0) {
      chipCenterX = chipRect.left + chipRect.width * 0.5 - stageRect.left;
    }
  }

  const minLeft = 8;
  const maxLeft = Math.max(minLeft, stageW - cardW - 8);
  const clampedLeft = Math.min(maxLeft, Math.max(minLeft, Math.round(chipCenterX - cardW * 0.5)));
  popRosterPopoverEl.style.left = `${clampedLeft}px`;

  if (popRosterCaretEl) {
    const caretX = Math.min(cardW - 18, Math.max(18, Math.round(chipCenterX - clampedLeft)));
    popRosterCaretEl.style.left = `${caretX}px`;
  }
}

function syncScrollsHintPosition() {
  if (!scrollsHintPopoverEl) return;
  const acChipEl = document.getElementById('academyHudChip');
  const isOpen = Boolean(state && uiState.scrollsHintOpen && !state.winner);
  scrollsHintPopoverEl.classList.toggle('open', isOpen);
  if (acChipEl) {
    acChipEl.classList.toggle('active', isOpen);
    acChipEl.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  }
  if (!isOpen || !canvasStage) return;

  const popBannerEl = document.getElementById('popCapBanner');
  const popBannerOpen = Boolean(popBannerEl && popBannerEl.classList.contains('open'));
  scrollsHintPopoverEl.style.bottom = popBannerOpen ? '54px' : '10px';

  const stageRect = canvasStage.getBoundingClientRect();
  const stageW = stageRect.width || canvasStage.clientWidth || 360;
  const cardW = scrollsHintPopoverEl.offsetWidth || Math.min(290, stageW - 16);

  let chipCenterX = stageW * 0.5;
  if (acChipEl) {
    const chipRect = acChipEl.getBoundingClientRect();
    if (chipRect.width > 0) {
      chipCenterX = chipRect.left + chipRect.width * 0.5 - stageRect.left;
    }
  }

  const minLeft = 8;
  const maxLeft = Math.max(minLeft, stageW - cardW - 8);
  const clampedLeft = Math.min(maxLeft, Math.max(minLeft, Math.round(chipCenterX - cardW * 0.5)));
  scrollsHintPopoverEl.style.left = `${clampedLeft}px`;

  if (scrollsHintCaretEl) {
    const caretX = Math.min(cardW - 18, Math.max(18, Math.round(chipCenterX - clampedLeft)));
    scrollsHintCaretEl.style.left = `${caretX}px`;
  }
}

function syncMovePopupPosition() {
  syncSacrificePopupPosition();
  syncAttackPopupPosition();
  syncTilePopoverPosition();
  syncUnitQuickPillPosition();
  syncPopRosterPosition();
  syncScrollsHintPosition();
  if (!movePopupEl) return;
  if (state && uiState.pendingRegimentMarch) {
    const pr = uiState.pendingRegimentMarch;
    positionFloatingTilePopup(movePopupEl, pr.rallyX, pr.rallyY, 108);
    return;
  }
  if (!state || !uiState.pendingMove) {
    movePopupEl.classList.remove('open');
    return;
  }
  const pm = uiState.pendingMove;
  positionFloatingTilePopup(movePopupEl, pm.toX, pm.toY, pm.combinePreview ? 132 : 84);
}

function clearSelectionModes({ preserveRegimentQueue = false } = {}) {
  uiState.selectedUnitId = null;
  uiState.selectedTowerId = null;
  uiState.standingRangePreview = null;
  uiState.threatPreview = null;
  uiState.reachable = null;
  uiState.pendingMove = null;
  uiState.pendingAttack = null;
  uiState.undoableMove = null;
  uiState.regimentMode = false;
  uiState.regimentUnitIds = [];
  uiState.regimentReachable = null;
  uiState.pendingRegimentMarch = null;
  if (!preserveRegimentQueue) {
    uiState.regimentQueue = [];
    uiState.regimentQueueTotal = 0;
    uiState.undoableRegimentMarch = null;
  }
  uiState.attackTargets = [];
  uiState.hoverForecast = null;
  uiState.pendingUnloadIdx = null;
  uiState.wagonDropTiles = [];
  uiState.confirmingSacrificeUnitId = null;
  uiState.confirmingDemolishBuildingId = null;
  uiState.mapSacrificeUnitId = null;
  uiState.popoverOpen = false;
  uiState.unitInfoOpen = false;
  uiState._lastPopoverKey = null;
  uiState.popRosterOpen = false;
  uiState.scrollsHintOpen = false;
  syncMovePopupPosition();
}

/**
 * Commit-on-Dismiss (DEC-032): Any owned unit that has already moved (`u.moved && !u.acted`)
 * automatically commits `Wait` (`u.acted = true`, grayed out ✓) as soon as the player clicks off or
 * switches selection away from it, so moved units never appear unmoved on the map or in Next Unit.
 */
function commitMovedUnitsToWait({ keepUnitId = null, keepQueue = false } = {}) {
  if (!state || state.activeTeam !== 1 || state.winner || aiPlaybackRunning) return false;
  if (uiState.undoableMove && uiState.undoableMove.unitId !== keepUnitId) {
    uiState.undoableMove = null;
  }
  const keepSet = new Set();
  if (keepUnitId) keepSet.add(keepUnitId);
  if (keepQueue && Array.isArray(uiState.regimentQueue)) {
    for (const qId of uiState.regimentQueue) keepSet.add(qId);
  }
  let committed = false;
  for (const u of state.units) {
    if (
      u.team === 1 &&
      !UNIT_TYPES[u.type]?.automated &&
      u.moved &&
      !u.acted &&
      !u.buildingTargetId &&
      !keepSet.has(u.id)
    ) {
      if (waitUnit(state, u.id)) {
        committed = true;
      }
    }
  }
  return committed;
}

function performPlayerSacrifice(unitId) {
  if (!state || aiPlaybackRunning || state.winner || state.activeTeam !== 1) return;
  const res = sacrificeUnit(state, 1, unitId);
  if (!res.ok) {
    if (res.reason) addLog(res.reason);
    return;
  }
  const u = res.sacrificed;
  vfx.spawnBurst(u.x, u.y, 'dust');
  vfx.addFloatingText(u.x, u.y, `-${res.popFreed} POP`, '#f87171', 1.0);
  const cargoNote = res.cargoCount > 0 ? ` (+${res.cargoCount} aboard)` : '';
  addLog(
    `Sacrificed ${UNIT_TYPES[u.type].name}${cargoNote} at [${u.x}, ${u.y}] (Pop ${res.popStatus.current}/${res.popStatus.cap}).`
  );
  clearSelectionModes();
  checkAndShowVictory();
  selectTile(u.x, u.y, { activateEntity: false, openPopover: false });
}

function selectTile(
  x,
  y,
  { activateEntity = true, openPopover = 'auto', preferredTab = null, playVoice = true, preserveRegimentQueue = false } = {}
) {
  if (state && state.activeTeam === 1 && !state.winner && !aiPlaybackRunning) {
    const targetUnit = activateEntity ? getUnitAt(state, x, y) : null;
    const keepUnitId =
      targetUnit && targetUnit.team === 1 && targetUnit.moved && !targetUnit.acted
        ? targetUnit.id
        : null;
    commitMovedUnitsToWait({ keepUnitId, keepQueue: preserveRegimentQueue });
  }
  uiState.selectedTile = { x, y };
  clearSelectionModes({ preserveRegimentQueue });

  if (!state || state.activeTeam !== 1 || state.winner || aiPlaybackRunning) {
    refreshHud();
    return;
  }

  // During Mandatory Start-of-Turn Sacrifice, pause wall mode & movement and pop floating Sacrifice pill on tapped owned unit (or Demolish popover on owned Guard Tower)
  if (isMandatorySacrificeActive(state, 1)) {
    uiState.wallBuildMode = false;
    uiState.wallBuilderUnitId = null;
    uiState.wallBlueprintTiles = [];
    uiState.wallValidTiles = null;
    if (activateEntity) {
      const unit = getUnitAt(state, x, y);
      if (unit && unit.team === 1) {
        uiState.selectedUnitId = unit.id;
        uiState.mapSacrificeUnitId = unit.id;
        uiState.confirmingSacrificeUnitId = unit.id;
        syncSacrificePopupPosition();
      } else {
        const bldg = getBuildingAt(state, x, y);
        if (bldg && bldg.team === 1 && (BUILDING_TYPES[bldg.type]?.popCost || 0) > 0) {
          uiState.popoverTab = 'building';
          uiState.popoverOpen = true;
        }
      }
    }
    refreshHud();
    return;
  }

  if (uiState.wallBuildMode && uiState.wallBuilderUnitId) {
    uiState.wallValidTiles = getValidNextWallBlueprintTiles(
      state,
      uiState.wallBuilderUnitId,
      uiState.wallBlueprintTiles
    );
    refreshHud();
    return;
  }

  const { visibleUnits } = computeVisibility(state, 1);
  const unit = getUnitAt(state, x, y);
  const visUnit = unit && (unit.team === 1 || visibleUnits.has(unit.id)) ? unit : null;
  const bldg = getBuildingAt(state, x, y);

  if (activateEntity) {
    if (unit && unit.team === 1 && !unit.acted) {
      uiState.selectedUnitId = unit.id;
      if (!unit.moved) {
        uiState.reachable = getReachableTiles(state, unit.id);
      }
      uiState.attackTargets = getAttackTargets(state, unit.id, false);
      if (playVoice) {
        unitAudio.playUnitVocal(state, unit, 'select');
      }
    } else if (bldg && bldg.team === 1 && bldg.type === 'tower' && !bldg.underConstruction && !bldg.acted) {
      uiState.selectedTowerId = bldg.id;
      uiState.attackTargets = getAttackTargets(state, bldg.id, true);
      uiState.standingRangePreview = getStandingAttackRange(state, bldg.id, true);
    } else if (visUnit && visUnit.team === 2) {
      uiState.threatPreview = getEnemyThreatRange(state, 1, visUnit.id, false);
    } else if (bldg && bldg.team === 2 && bldg.type === 'tower' && !bldg.underConstruction) {
      uiState.threatPreview = getEnemyThreatRange(state, 1, bldg.id, true);
    }
  }

  // Default preferred tab even when full popover starts collapsed in Move-First / Threat-Preview mode
  if (preferredTab) {
    uiState.popoverTab = preferredTab;
  } else if (visUnit && bldg) {
    uiState.popoverTab = visUnit.team === 1 && visUnit.acted && bldg.team === 1 ? 'building' : 'unit';
  } else if (visUnit) {
    uiState.popoverTab = 'unit';
  } else {
    uiState.popoverTab = 'building';
  }

  // Option 1 ("Move First, Menu on Demand") + Enemy Threat Range Preview: keep map 100% unobstructed on 1st tap
  const preferUnobstructedMap = Boolean(
    uiState.selectedUnitId ||
      (uiState.selectedTowerId && (uiState.attackTargets.length > 0 || uiState.standingRangePreview)) ||
      uiState.threatPreview
  );
  const shouldOpenFullPopover =
    openPopover === true || (openPopover === 'auto' && !preferUnobstructedMap);

  // DEC-040: Clicking empty Plains/Deer/Forest/etc. no longer pops up a Wall Builder modal
  if (shouldOpenFullPopover && (visUnit || bldg)) {
    uiState.popoverOpen = true;
  } else {
    uiState.popoverOpen = false;
  }

  refreshHud();
}

function getDefaultGameplayZoom(gridSize) {
  // Choose an opening zoom that gives comfortable ~36-46px tactile tiles across both portrait phones and wide desktops
  const { width, height } = renderer.getViewportCssSize();
  const maxAxis = Math.max(width, height);
  if (gridSize >= 24) {
    return maxAxis < 780 ? 1.65 : 1.35;
  }
  if (gridSize >= 20) {
    return maxAxis < 780 ? 1.42 : 1.18;
  }
  return maxAxis < 780 ? 1.25 : 1.05;
}

function focusCameraOnStartingBase() {
  const p1Hq = state.buildings.find(b => b.team === 1 && b.type === 'hq') || { x: 2, y: state.size - 3 };
  const p1FirstVillager = state.units.find(u => u.team === 1 && u.type === 'villager') || p1Hq;
  const defaultZoom = getDefaultGameplayZoom(state.size);
  const focusX = Math.min(state.size - 1, p1Hq.x + 3);
  const focusY = Math.max(0, p1Hq.y - 3);
  renderer.resetCamera(state.size, { x: focusX, y: focusY }, defaultZoom);
  updateZoomReadout();
  return p1FirstVillager;
}

function startNewMatch({
  playerFaction = 'egyptians',
  aiFaction = 'greeks',
  fogOfWar = true,
  resourceExhaustion = chosenResourceExhaustion,
  proliferationRate = chosenProliferationRate,
  mapSize = chosenMapSize,
  mapDensity = chosenMapDensity,
  aiDifficulty = chosenAiDifficulty,
  aiPlaystyle = chosenAiPlaystyle
} = {}) {
  chosenMapSize = MAP_SIZES[mapSize] ? mapSize : 'medium';
  chosenMapDensity = MAP_DENSITIES[mapDensity] ? mapDensity : 'medium';
  chosenAiDifficulty = AI_DIFFICULTIES[aiDifficulty] ? aiDifficulty : 'skirmish';
  chosenAiPlaystyle = AI_PLAYSTYLES[aiPlaystyle] ? aiPlaystyle : 'balanced';
  chosenResourceExhaustion = resourceExhaustion !== false;
  chosenProliferationRate = PROLIFERATION_RATES[proliferationRate] ? proliferationRate : 'medium';
  state = createGameState({
    playerFaction,
    aiFaction,
    fogOfWar,
    resourceExhaustion: chosenResourceExhaustion,
    proliferationRate: chosenProliferationRate,
    mapSize: chosenMapSize,
    mapDensity: chosenMapDensity,
    aiDifficulty: chosenAiDifficulty,
    aiPlaystyle: chosenAiPlaystyle
  });
  uiState.wallBuildMode = false;
  uiState.wallBuilderUnitId = null;
  uiState.wallBlueprintTiles = [];
  uiState.wallValidTiles = null;
  clearSelectionModes();
  closeMenuDrawer();
  logs.length = 0;

  document.getElementById('victoryModal').classList.remove('open');
  document.getElementById('setupModal').classList.remove('open');
  syncSwitchUI(document.getElementById('toggleFogBtn'), state.fogOfWar);
  syncSwitchUI(document.getElementById('toggleGridBtn'), renderer.showGrid);
  syncSwitchUI(document.getElementById('toggleVoicesBtn'), unitAudio.enabled);
  syncSwitchUI(document.getElementById('toggleBattleAnimBtn'), battleTheater.enabled);
  unitAudio.preloadFaction(playerFaction);
  battleTheater.preloadCoreAssets();
  syncMinimapVisibility();

  const p1FirstVillager = focusCameraOnStartingBase();

  const prolifLabel = PROLIFERATION_RATES[chosenProliferationRate]?.label || 'Medium';
  addLog(
    `Campaign started (${state.size}×${state.size}, ${MAP_DENSITIES[chosenMapDensity].label} density, ${
      state.resourceExhaustion ? `Proliferation: ${prolifLabel}` : 'Infinite Resources'
    }, ${AI_DIFFICULTIES[chosenAiDifficulty].label} · ${AI_PLAYSTYLES[chosenAiPlaystyle].label} AI): ${FACTIONS[playerFaction].name} vs. ${FACTIONS[aiFaction].name}.`
  );
  showTurnBanner(state.day);
  selectTile(p1FirstVillager.x, p1FirstVillager.y, { activateEntity: false, openPopover: false });
}

function restartCurrentCampaign() {
  if (!state || aiPlaybackRunning) return;
  state = restartGameState(state);
  uiState.wallBuildMode = false;
  uiState.wallBuilderUnitId = null;
  uiState.wallBlueprintTiles = [];
  uiState.wallValidTiles = null;
  clearSelectionModes();
  closeMenuDrawer();
  logs.length = 0;

  document.getElementById('victoryModal').classList.remove('open');
  syncSwitchUI(document.getElementById('toggleFogBtn'), state.fogOfWar);

  const p1FirstVillager = focusCameraOnStartingBase();
  addLog(`Campaign restarted at Day 1 (${FACTIONS[state.players[1].faction].name} vs. ${FACTIONS[state.players[2].faction].name}).`);
  showTurnBanner(state.day);
  selectTile(p1FirstVillager.x, p1FirstVillager.y, { activateEntity: false, openPopover: false });
}

async function executeConfirmedMove(movingId, toX, toY) {
  if (!state || aiPlaybackRunning || state.winner || state.activeTeam !== 1) return;
  const movingUnitBefore = getUnitById(state, movingId);
  const fromX = movingUnitBefore ? movingUnitBefore.x : toX;
  const fromY = movingUnitBefore ? movingUnitBefore.y : toY;
  const wasHarvesting = Boolean(movingUnitBefore && movingUnitBefore.type === 'villager' && movingUnitBefore.harvesting);
  const preMoveVis = computeVisibility(state, 1);
  const preMoveVisibleEnemies = new Set(
    [...preMoveVis.visibleUnits].filter(id => {
      const u = getUnitById(state, id);
      return Boolean(u && u.team !== 1);
    })
  );

  const mv = moveUnit(state, movingId, toX, toY);
  if (!mv.ok) {
    clearSelectionModes();
    refreshHud();
    return;
  }

  if (movingUnitBefore) {
    unitAudio.playUnitVocal(state, movingUnitBefore, 'move');
  }

  clearSelectionModes();
  uiState.selectedTile = { x: toX, y: toY };
  refreshHud();
  const hasGate = mv.path.some(([px, py]) => {
    const b = getBuildingAt(state, px, py);
    return Boolean(b && b.type === 'gate');
  });
  await vfx.playMove(movingId, mv.path, { hasGate, ghostUnit: mv.ghostUnit || null });

  if (mv.loadedIntoWagon) {
    addLog(`Loaded soldier into Wagon at [${toX}, ${toY}].`);
    selectTile(toX, toY, { activateEntity: true, openPopover: false, playVoice: false });
    return;
  }
  if (mv.mergedIntoId) {
    const mergedUnit = getUnitById(state, mv.mergedIntoId);
    const uName = mergedUnit ? UNIT_TYPES[mergedUnit.type].name : 'Unit';
    vfx.spawnBurst(toX, toY, 'sparks');
    vfx.addFloatingText(toX, toY, `🔗 ${mv.newHp} HP`, '#4ade80', 1.12);
    const refParts = [];
    if (mv.refund?.meat > 0) refParts.push(`+${mv.refund.meat}🥩`);
    if (mv.refund?.coin > 0) refParts.push(`+${mv.refund.coin}🪙`);
    if (refParts.length > 0) {
      vfx.addFloatingText(toX, Math.max(0, toY - 0.38), refParts.join(' '), '#fde047', 1.0);
    }
    const refundNote = refParts.length > 0 ? ` · Refunded ${refParts.join(' ')}` : '';
    addLog(
      `Combined ${uName} (${mv.sourceHp} + ${mv.targetStartHp} → ${mv.newHp} HP) at [${toX}, ${toY}]${refundNote}.`
    );
    selectTile(toX, toY, { activateEntity: false, openPopover: false });
    return;
  }
  if (mv.ambushed) {
    addLog('Ambush! Movement halted by hidden enemy in Forest!');
    refreshHud();
    return;
  }

  const movedUnit = getUnitById(state, movingId);
  if (movedUnit && !movedUnit.acted) {
    // DEC-037: Check whether moving uncovered any previously unseen enemy unit in Fog of War
    const postMoveVis = computeVisibility(state, 1);
    const revealedNewEnemy = [...postMoveVis.visibleUnits].some(id => {
      if (preMoveVisibleEnemies.has(id)) return false;
      const u = getUnitById(state, id);
      return Boolean(u && u.team !== 1);
    });
    // Consistent Post-Move Rule (DEC-032): Always prompt with the Action Card immediately after moving
    // (even if Wait is the only available action); clicking anywhere off the card auto-commits Wait (✓).
    selectTile(movedUnit.x, movedUnit.y, {
      activateEntity: true,
      openPopover: true,
      preferredTab: 'unit',
      playVoice: false
    });
    uiState.undoableMove = {
      unitId: movedUnit.id,
      fromX,
      fromY,
      wasHarvesting,
      revealedNewEnemy
    };
    refreshHud();
    return;
  }
  selectTile(toX, toY, { activateEntity: false, openPopover: false });
}

function performUndoMove() {
  if (!state || aiPlaybackRunning || state.winner || state.activeTeam !== 1) return;
  if (uiState.undoableRegimentMarch && !uiState.undoableRegimentMarch.revealedNewEnemy) {
    performUndoRegimentMarch();
    return;
  }
  const um = uiState.undoableMove;
  if (!um || um.revealedNewEnemy) return;
  const res = undoUnitMove(state, um.unitId, um.fromX, um.fromY, um.wasHarvesting);
  if (!res.ok) {
    if (res.reason) addLog(res.reason);
    return;
  }
  const uName = UNIT_TYPES[res.unit.type]?.name || 'Unit';
  uiState.undoableMove = null;
  vfx.addFloatingText(um.fromX, um.fromY, '↩️ Undone', '#7dd3fc', 0.96);
  addLog(`Undid move for ${uName} (returned to [${um.fromX}, ${um.fromY}]).`);
  // Unselect cleanly so the player can immediately tap HQ/Town Market or re-select the unit
  selectTile(um.fromX, um.fromY, { activateEntity: false, openPopover: false });
}

// =========================================================================
// Regiment Multi-Unit Selection, Elastic March & Post-March Queue (DEC-039)
// =========================================================================
function enterRegimentMode(firstUnitId) {
  if (!state || aiPlaybackRunning || state.winner || state.activeTeam !== 1) return false;
  const check = canAddUnitToRegiment(state, [], firstUnitId);
  if (!check.ok) {
    if (check.reason) addLog(check.reason);
    return false;
  }
  const u = getUnitById(state, firstUnitId);
  if (!u) return false;
  commitMovedUnitsToWait();
  clearSelectionModes();
  uiState.regimentMode = true;
  uiState.regimentUnitIds = [u.id];
  uiState.selectedTile = { x: u.x, y: u.y };
  uiState.regimentReachable = getRegimentReachableTiles(state, uiState.regimentUnitIds);
  unitAudio.playUnitVocal(state, u, 'select');
  vfx.addFloatingText(u.x, u.y, '⚔️ Regiment (1)', '#fde047', 0.95);
  addLog(`Regiment Mode: ${UNIT_TYPES[u.type].name} selected as leader. Tap nearby idle units to group (max ${MAX_REGIMENT_SIZE}), then tap a blue Rally Square.`);
  refreshHud();
  return true;
}

function focusNextRegimentQueueUnit() {
  if (!state || state.winner || state.activeTeam !== 1) {
    clearSelectionModes();
    refreshHud();
    return false;
  }
  uiState.regimentQueue = (uiState.regimentQueue || []).filter(id => {
    const u = getUnitById(state, id);
    return Boolean(u && u.team === 1 && !u.acted && !u.buildingTargetId);
  });
  if (uiState.regimentQueue.length === 0) {
    clearSelectionModes();
    refreshHud();
    return false;
  }
  const nextId = uiState.regimentQueue[0];
  const u = getUnitById(state, nextId);
  if (!u) {
    clearSelectionModes();
    refreshHud();
    return false;
  }
  selectTile(u.x, u.y, {
    activateEntity: true,
    openPopover: true,
    preferredTab: 'unit',
    playVoice: false,
    preserveRegimentQueue: true
  });
  renderer.panToTileSmooth(u.x, u.y, state.size, { durationMs: 260, edgeMarginPx: 88 });
  return true;
}

function advanceRegimentQueue({ commitCurrent = false, keepUndo = false } = {}) {
  if (!keepUndo) {
    uiState.undoableRegimentMarch = null;
  }
  if (commitCurrent && uiState.regimentQueue.length > 0) {
    const curId = uiState.regimentQueue[0];
    const cur = getUnitById(state, curId);
    if (cur && cur.team === 1 && cur.moved && !cur.acted && !cur.buildingTargetId) {
      waitUnit(state, cur.id);
    }
  }
  return focusNextRegimentQueueUnit();
}

function waitAllRegimentQueue() {
  if (!state || state.activeTeam !== 1 || state.winner || aiPlaybackRunning) return;
  let waitedCount = 0;
  for (const id of uiState.regimentQueue || []) {
    const u = getUnitById(state, id);
    if (u && u.team === 1 && !u.acted && !u.buildingTargetId) {
      if (waitUnit(state, u.id)) waitedCount++;
    }
  }
  clearSelectionModes();
  if (waitedCount > 0) {
    addLog(`Regiment held formation (${waitedCount} unit${waitedCount > 1 ? 's' : ''} waited).`);
  }
  refreshHud();
}

function performUndoRegimentMarch() {
  if (!state || aiPlaybackRunning || state.winner || state.activeTeam !== 1) return;
  const um = uiState.undoableRegimentMarch;
  if (!um || um.revealedNewEnemy || !Array.isArray(um.undoRecords) || um.undoRecords.length === 0) return;
  const res = undoRegimentMarch(state, um.undoRecords);
  if (!res.ok) {
    if (res.reason) addLog(res.reason);
    return;
  }
  const firstRec = um.undoRecords[0];
  clearSelectionModes();
  vfx.addFloatingText(firstRec.fromX, firstRec.fromY, `↩️ Undid March (${res.restoredCount})`, '#7dd3fc', 0.98);
  addLog(`Undid Regiment March (${res.restoredCount} unit${res.restoredCount > 1 ? 's' : ''} returned to starting positions).`);
  selectTile(firstRec.fromX, firstRec.fromY, { activateEntity: false, openPopover: false });
}

async function executeConfirmedRegimentMarch(plan) {
  if (!state || aiPlaybackRunning || state.winner || state.activeTeam !== 1 || !plan) return;
  const anchorBefore = getUnitById(state, plan.anchorId);
  const res = executeRegimentMarch(state, plan);
  if (!res.ok) {
    if (res.reason) addLog(res.reason);
    clearSelectionModes();
    refreshHud();
    return;
  }

  if (anchorBefore) {
    unitAudio.playUnitVocal(state, anchorBefore, 'move');
  }

  clearSelectionModes();
  uiState.selectedTile = { x: plan.rallyX, y: plan.rallyY };
  refreshHud();

  const animMoves = res.executedMoves.map(em => ({
    unitId: em.unitId,
    path: em.path,
    hasGate: em.path.some(([px, py]) => {
      const b = getBuildingAt(state, px, py);
      return Boolean(b && b.type === 'gate');
    })
  }));
  await vfx.playMultiMove(animMoves);

  if (res.ambushed) {
    addLog('Ambush! Regiment march halted by hidden enemy in Forest!');
    const ambUnit = getUnitById(state, res.ambushedUnitId);
    if (ambUnit) {
      uiState.selectedTile = { x: ambUnit.x, y: ambUnit.y };
      vfx.addFloatingText(ambUnit.x, ambUnit.y, '⚠️ Ambush!', '#f97316', 1.1);
    }
    refreshHud();
    return;
  }

  if (res.actionQueue.length > 0) {
    uiState.regimentQueue = [...res.actionQueue];
    uiState.regimentQueueTotal = res.actionQueue.length;
    uiState.undoableRegimentMarch = {
      undoRecords: res.undoRecords,
      revealedNewEnemy: res.revealedNewEnemy
    };
    addLog(
      `Regiment marched (${res.executedMoves.length} units) — ${res.actionQueue.length} unit${
        res.actionQueue.length > 1 ? 's' : ''
      } ready to act.`
    );
    focusNextRegimentQueueUnit();
    return;
  }

  // Pure cross-map march: every unit finished as Wait (✓). Keep 1-tap Undo March pill if no hidden enemy spotted!
  if (!res.revealedNewEnemy && res.undoRecords.length > 0) {
    uiState.undoableRegimentMarch = {
      undoRecords: res.undoRecords,
      revealedNewEnemy: false
    };
  }
  addLog(`Regiment marched in formation (${res.executedMoves.length} units positioned & waited).`);
  refreshHud();
}

async function executeConfirmedMoveAndAttack(attackerId, moveToX, moveToY, targetX, targetY) {
  if (!state || aiPlaybackRunning || state.winner || state.activeTeam !== 1) return;
  const attackerBefore = getUnitById(state, attackerId);
  const mv = moveUnit(state, attackerId, moveToX, moveToY);
  if (!mv.ok) {
    clearSelectionModes();
    refreshHud();
    return;
  }
  if (attackerBefore) {
    unitAudio.playUnitVocal(state, attackerBefore, 'move');
  }
  clearSelectionModes();
  uiState.selectedTile = { x: moveToX, y: moveToY };
  refreshHud();
  const hasGate = mv.path.some(([px, py]) => {
    const b = getBuildingAt(state, px, py);
    return Boolean(b && b.type === 'gate');
  });
  await vfx.playMove(attackerId, mv.path, { hasGate, ghostUnit: mv.ghostUnit || null });

  if (mv.ambushed) {
    addLog('Ambush! Movement halted by hidden enemy in Forest!');
    refreshHud();
    return;
  }
  await executeConfirmedAttack(attackerId, targetX, targetY, false);
}

async function playCombatSequence(cr) {
  if (!cr) return;
  if (battleTheater.enabled) {
    await battleTheater.playCombat(cr);
    vfx.applyCombatPlaybackResult(cr);
    vfx.addFloatingText(cr.targetX, cr.targetY, `-${cr.damage}`, '#ef4444', 1.1);
    if (cr.counterDamage > 0) {
      vfx.addFloatingText(cr.fromX, cr.fromY, `-${cr.counterDamage}`, '#fb923c', 1.0);
    }
    return;
  }
  await vfx.playCombat(cr);
}

async function executeConfirmedAttack(attackerId, targetX, targetY, isTower) {
  if (!state || aiPlaybackRunning || state.winner || state.activeTeam !== 1) return;
  const hadQueue = uiState.regimentQueue.length > 0;
  const attackerUnitBefore = !isTower ? getUnitById(state, attackerId) : null;
  const res = executeCombat(state, attackerId, targetX, targetY, isTower);
  if (!res.ok) {
    clearSelectionModes();
    refreshHud();
    return;
  }
  if (attackerUnitBefore) {
    unitAudio.playUnitVocal(state, attackerUnitBefore, 'move');
  }
  const cr = res.combatResult;
  uiState.undoableRegimentMarch = null;
  clearSelectionModes({ preserveRegimentQueue: hadQueue });
  uiState.selectedTile = { x: targetX, y: targetY };
  refreshHud();
  await playCombatSequence(cr);
  if (cr.lootedCoins > 0) {
    vfx.addFloatingText(targetX, Math.max(0, targetY - 0.35), `+${cr.lootedCoins} 🪙 Looted!`, '#fde047', 1.15);
    addLog(`Plundered +${cr.lootedCoins} Coin from enemy Trade Donkey!`);
  } else if (cr.academyDestroyed) {
    vfx.spawnBurst(targetX, targetY, 'explosion');
    vfx.addFloatingText(targetX, Math.max(0, targetY - 0.45), '🔥 Grand Academy Burned!', '#f87171', 1.25);
    addLog('🔥 BURNING OF THE GRAND ACADEMY! The enemy Grand Academy was razed and can never be rebuilt!');
    showEventBanner('🔥 Grand Academy Burned!', 'Enemy future research is permanently lost');
  } else {
    addLog(
      `${isTower ? 'Guard Tower' : UNIT_TYPES[cr.attackerType].name} hit ${
        cr.isBuilding ? BUILDING_TYPES[cr.defenderType].name : UNIT_TYPES[cr.defenderType].name
      } for -${cr.damage} HP${cr.counterDamage > 0 ? ` (counter -${cr.counterDamage} HP)` : ''}.`
    );
  }
  checkAndShowVictory();
  if (!state.winner && hadQueue && uiState.regimentQueue.length > 0) {
    advanceRegimentQueue();
    return;
  }
  refreshHud();
}

// Floating Move, Attack, Sacrifice, Quick Pill & Popover Handlers
confirmMoveBtn.addEventListener('click', async e => {
  e.stopPropagation();
  if (uiState.pendingRegimentMarch) {
    const plan = uiState.pendingRegimentMarch;
    uiState.pendingRegimentMarch = null;
    syncMovePopupPosition();
    await executeConfirmedRegimentMarch(plan);
    return;
  }
  if (!uiState.pendingMove) return;
  const { unitId, toX, toY } = uiState.pendingMove;
  uiState.pendingMove = null;
  syncMovePopupPosition();
  await executeConfirmedMove(unitId, toX, toY);
});

cancelMoveBtn.addEventListener('click', e => {
  e.stopPropagation();
  if (uiState.pendingRegimentMarch) {
    // Keep Regiment selected so the player can tap a different Rally Square without re-selecting the squad
    uiState.pendingRegimentMarch = null;
    syncMovePopupPosition();
    refreshHud();
    return;
  }
  clearSelectionModes();
  refreshHud();
});

confirmAttackBtn?.addEventListener('click', async e => {
  e.stopPropagation();
  if (!uiState.pendingAttack) return;
  const { attackerId, targetX, targetY, isTower, moveToX, moveToY } = uiState.pendingAttack;
  uiState.pendingAttack = null;
  syncMovePopupPosition();
  if (!isTower && moveToX !== undefined && moveToY !== undefined) {
    await executeConfirmedMoveAndAttack(attackerId, moveToX, moveToY, targetX, targetY);
  } else {
    await executeConfirmedAttack(attackerId, targetX, targetY, isTower);
  }
});

cancelAttackBtn?.addEventListener('click', e => {
  e.stopPropagation();
  const pa = uiState.pendingAttack;
  const movedAttacker =
    pa && !pa.isTower && state ? getUnitById(state, pa.attackerId) : null;
  if (movedAttacker && movedAttacker.team === 1 && movedAttacker.moved && !movedAttacker.acted) {
    uiState.pendingAttack = null;
    uiState.popoverOpen = true;
    uiState.popoverTab = 'unit';
    syncMovePopupPosition();
    refreshHud();
    return;
  }
  clearSelectionModes();
  refreshHud();
});

confirmMapSacrificeBtn?.addEventListener('click', e => {
  e.stopPropagation();
  if (!uiState.mapSacrificeUnitId) return;
  performPlayerSacrifice(uiState.mapSacrificeUnitId);
});

cancelMapSacrificeBtn?.addEventListener('click', e => {
  e.stopPropagation();
  clearSelectionModes();
  refreshHud();
});

// Quick Pill Controls ("Move First, Menu on Demand" + Standing / Enemy Range Previews + Regiment Mode)
quickPillGroupBtn?.addEventListener('click', e => {
  e.stopPropagation();
  if (!state || !uiState.selectedUnitId) return;
  enterRegimentMode(uiState.selectedUnitId);
});

quickPillActionsBtn?.addEventListener('click', e => {
  e.stopPropagation();
  uiState.standingRangePreview = null;
  uiState.popoverOpen = true;
  if (uiState.selectedUnitId) {
    uiState.popoverTab = 'unit';
  } else if (uiState.threatPreview && !uiState.threatPreview.isTower) {
    uiState.popoverTab = 'unit';
  } else {
    uiState.popoverTab = 'building';
  }
  refreshHud();
});

quickPillBldgBtn?.addEventListener('click', e => {
  e.stopPropagation();
  uiState.standingRangePreview = null;
  uiState.popoverOpen = true;
  uiState.popoverTab = 'building';
  refreshHud();
});

quickPillUndoBtn?.addEventListener('click', e => {
  e.stopPropagation();
  performUndoMove();
});

quickPillWaitBtn?.addEventListener('click', e => {
  e.stopPropagation();
  if (!state || !uiState.selectedUnitId) return;
  const u = getUnitById(state, uiState.selectedUnitId);
  if (!u || u.team !== 1 || u.acted) return;
  const wasHarvesting = Boolean(u.type === 'villager' && u.harvesting);
  if (waitUnit(state, u.id)) {
    if (wasHarvesting) {
      vfx.addFloatingText(u.x, u.y, 'Stopped', '#cbd5e1', 0.92);
      addLog(`Villager stopped gathering and waited at [${u.x}, ${u.y}].`);
    } else {
      addLog(`${UNIT_TYPES[u.type].name} waited at [${u.x}, ${u.y}].`);
    }
    if (uiState.regimentQueue.length > 0) {
      advanceRegimentQueue();
      return;
    }
    selectTile(u.x, u.y, { activateEntity: false, openPopover: false });
  }
});

quickPillCloseBtn?.addEventListener('click', e => {
  e.stopPropagation();
  if (uiState.regimentQueue.length > 0) {
    advanceRegimentQueue({ commitCurrent: true });
    return;
  }
  commitMovedUnitsToWait();
  clearSelectionModes();
  refreshHud();
});

collapsePopoverToMapBtn?.addEventListener('click', e => {
  e.stopPropagation();
  uiState.popoverOpen = false;
  uiState.unitInfoOpen = false;
  uiState.confirmingSacrificeUnitId = null;
  uiState.confirmingDemolishBuildingId = null;
  refreshHud();
});

unitInfoToggleBtn?.addEventListener('click', e => {
  e.stopPropagation();
  if (!uiState.popoverOpen || uiState.popoverTab !== 'unit') return;
  uiState.unitInfoOpen = !uiState.unitInfoOpen;
  if (!uiState.unitInfoOpen) {
    uiState.confirmingSacrificeUnitId = null;
  }
  const myTurn = Boolean(state && state.activeTeam === 1 && !aiPlaybackRunning && !state.winner);
  renderTilePopover(myTurn);
  syncTilePopoverPosition();
});

closeUnitInfoBtn?.addEventListener('click', e => {
  e.stopPropagation();
  uiState.unitInfoOpen = false;
  uiState.confirmingSacrificeUnitId = null;
  syncTilePopoverPosition();
});

closePopoverBtn?.addEventListener('click', e => {
  e.stopPropagation();
  if (uiState.regimentQueue.length > 0) {
    advanceRegimentQueue({ commitCurrent: true });
    return;
  }
  commitMovedUnitsToWait();
  clearSelectionModes();
  refreshHud();
});

function exitWallBlueprintMode({ reopenBuilderCard = false } = {}) {
  const prevBuilderId = uiState.wallBuilderUnitId;
  uiState.wallBuildMode = false;
  uiState.wallBuilderUnitId = null;
  uiState.wallBlueprintTiles = [];
  uiState.wallStepBackPreview = null;
  uiState.wallValidTiles = null;
  if (reopenBuilderCard && prevBuilderId && state) {
    const bUnit = getUnitById(state, prevBuilderId);
    if (bUnit && bUnit.team === 1 && !bUnit.acted) {
      uiState.selectedTile = { x: bUnit.x, y: bUnit.y };
      uiState.selectedUnitId = bUnit.id;
      uiState.popoverOpen = true;
      uiState.popoverTab = 'unit';
    }
  }
  refreshHud();
}

function enterVillagerWallBuilderMode(villagerId) {
  if (!state || aiPlaybackRunning || state.winner || state.activeTeam !== 1) return false;
  const info = canVillagerStartWallBuilder(state, villagerId);
  if (!info.ok) {
    const msg = !info.canBuildHere
      ? 'Cannot build a Wall on this terrain.'
      : !info.hasStepBack
      ? 'No open adjacent square for the Villager to step back onto.'
      : 'Insufficient Wood or Coin to build a Wall.';
    addLog(msg);
    return false;
  }
  const v = getUnitById(state, villagerId);
  if (!v) return false;
  uiState.popoverOpen = false;
  uiState.pendingMove = null;
  uiState.pendingAttack = null;
  uiState.wallBuildMode = true;
  uiState.wallBuilderUnitId = v.id;
  uiState.wallBlueprintTiles = [{ x: v.x, y: v.y }];
  uiState.wallValidTiles = getValidNextWallBlueprintTiles(state, v.id, uiState.wallBlueprintTiles);
  uiState.wallStepBackPreview = resolveWallBuilderStepBackTile(state, v.id, uiState.wallBlueprintTiles);
  uiState.selectedTile = { x: v.x, y: v.y };
  refreshHud();
  return true;
}

document.getElementById('undoWallBlueprintBtn')?.addEventListener('click', e => {
  e.stopPropagation();
  if (!uiState.wallBuildMode || !uiState.wallBuilderUnitId || uiState.wallBlueprintTiles.length <= 1) return;
  uiState.wallBlueprintTiles = uiState.wallBlueprintTiles.slice(0, -1);
  uiState.wallValidTiles = getValidNextWallBlueprintTiles(
    state,
    uiState.wallBuilderUnitId,
    uiState.wallBlueprintTiles
  );
  uiState.wallStepBackPreview = resolveWallBuilderStepBackTile(
    state,
    uiState.wallBuilderUnitId,
    uiState.wallBlueprintTiles
  );
  refreshHud();
});

document.getElementById('confirmWallBlueprintBtn')?.addEventListener('click', e => {
  e.stopPropagation();
  if (!state || !uiState.wallBuildMode || !uiState.wallBuilderUnitId) return;
  if (uiState.wallBlueprintTiles.length === 0) return;
  const builderId = uiState.wallBuilderUnitId;
  const builder = getUnitById(state, builderId);
  const tiles = [...uiState.wallBlueprintTiles];
  const res = startVillagerWallBlueprint(state, builderId, tiles);
  if (!res.ok) {
    if (res.reason) addLog(res.reason);
    return;
  }
  uiState.undoableMove = null;
  if (builder) unitAudio.playUnitVocal(state, builder, 'move');
  for (const b of res.buildings) {
    vfx.spawnBurst(b.x, b.y, 'dust');
  }
  for (const dw of res.displacedWildlife || []) {
    const label = dw.terrain.includes('deer') ? '🦌 Fled!' : '🐇 Fled!';
    vfx.addFloatingText(dw.toX, dw.toY, label, '#fde047', 0.92);
  }
  const wildlifeNote =
    res.displacedWildlife?.length > 0
      ? ` · ${res.displacedWildlife.length} wildlife fled to adjacent Plains`
      : res.eliminatedWildlifeCount > 0
      ? ` · ${res.eliminatedWildlifeCount} boxed-in wildlife cleared`
      : '';
  addLog(
    `Villager started building ${res.buildings.length} Stone Wall${res.buildings.length > 1 ? 's' : ''} (${
      res.buildDays
    } day${res.buildDays > 1 ? 's' : ''}${wildlifeNote}).`
  );
  exitWallBlueprintMode();
  if (uiState.regimentQueue.length > 0) {
    advanceRegimentQueue();
    return;
  }
  if (builder) {
    selectTile(builder.x, builder.y, { activateEntity: false, openPopover: false });
  }
});

document.getElementById('exitWallPaintBtn')?.addEventListener('click', e => {
  e.stopPropagation();
  exitWallBlueprintMode({ reopenBuilderCard: true });
});

popChipBtnEl?.addEventListener('click', e => {
  e.stopPropagation();
  if (!state || state.winner) return;
  const nextOpen = !uiState.popRosterOpen;
  uiState.popRosterOpen = nextOpen;
  if (nextOpen) {
    closeMenuDrawer();
    uiState.scrollsHintOpen = false;
    uiState.popoverOpen = false;
    uiState.confirmingSacrificeUnitId = null;
    uiState.confirmingDemolishBuildingId = null;
  }
  refreshHud();
});

closePopRosterBtn?.addEventListener('click', e => {
  e.stopPropagation();
  uiState.popRosterOpen = false;
  refreshHud();
});

popRosterPopoverEl?.addEventListener('click', e => {
  e.stopPropagation();
});

closeScrollsHintBtn?.addEventListener('click', e => {
  e.stopPropagation();
  uiState.scrollsHintOpen = false;
  refreshHud();
});

scrollsHintPopoverEl?.addEventListener('click', e => {
  e.stopPropagation();
});

async function handleBoardTap(clientX, clientY) {
  if (!state) return;

  if (menuDrawerEl?.classList.contains('open')) {
    closeMenuDrawer();
    return;
  }

  if (uiState.popRosterOpen) {
    uiState.popRosterOpen = false;
    syncPopRosterPosition();
  }
  if (uiState.scrollsHintOpen) {
    uiState.scrollsHintOpen = false;
    syncScrollsHintPosition();
  }

  if (battleTheater.isActive) {
    battleTheater.handleTapSkip();
    return;
  }
  if (aiPlaybackRunning && renderer.cameraTween) {
    renderer.skipCameraTween();
    return;
  }
  if (vfx.isBusy) {
    vfx.skipActive();
    return;
  }
  if (aiPlaybackRunning || state.winner || state.activeTeam !== 1) return;

  const { x, y } = renderer.clientToGrid(clientX, clientY, state.size);

  // 1. Root-Anchored Villager Wall Blueprint Builder Mode (DEC-043): tile #1 locked on Villager square + live step-back preview
  if (uiState.wallBuildMode) {
    const builder = uiState.wallBuilderUnitId ? getUnitById(state, uiState.wallBuilderUnitId) : null;
    if (!builder || builder.team !== 1 || builder.acted || builder.buildingTargetId) {
      exitWallBlueprintMode();
      return;
    }

    const existingIdx = uiState.wallBlueprintTiles.findIndex(t => t.x === x && t.y === y);
    if (existingIdx === 0) {
      vfx.addFloatingText(x, y, 'Root tile (Cancel to exit)', '#fde047', 0.82);
      uiState.selectedTile = { x, y };
      refreshHud();
      return;
    }
    if (existingIdx > 0) {
      const nextList = uiState.wallBlueprintTiles.filter((_, i) => i !== existingIdx);
      if (isWallBlueprintConnectedToVillager(builder, nextList)) {
        uiState.wallBlueprintTiles = nextList;
        uiState.wallValidTiles = getValidNextWallBlueprintTiles(state, builder.id, uiState.wallBlueprintTiles);
        uiState.wallStepBackPreview = resolveWallBuilderStepBackTile(state, builder.id, uiState.wallBlueprintTiles);
        uiState.selectedTile = { x, y };
        refreshHud();
      } else {
        vfx.addFloatingText(x, y, 'Trim from ends', '#fca5a5', 0.85);
      }
      return;
    }

    if (uiState.wallValidTiles && uiState.wallValidTiles.has(`${x},${y}`)) {
      uiState.wallBlueprintTiles = [...uiState.wallBlueprintTiles, { x, y }];
      uiState.wallValidTiles = getValidNextWallBlueprintTiles(state, builder.id, uiState.wallBlueprintTiles);
      uiState.wallStepBackPreview = resolveWallBuilderStepBackTile(state, builder.id, uiState.wallBlueprintTiles);
      uiState.selectedTile = { x, y };
      refreshHud();
      return;
    }

    // Tapping outside valid tiles does not accidentally lose the painted blueprint; inspect terrain silently
    uiState.selectedTile = { x, y };
    refreshHud();
    return;
  }

  // 2. Transport Unload Drop Mode (loading/unloading never exhausts transport vehicles)
  if (uiState.pendingUnloadIdx !== null && uiState.selectedUnitId) {
    if (uiState.wagonDropTiles.some(t => t.x === x && t.y === y)) {
      const wagonUnit = getUnitById(state, uiState.selectedUnitId);
      const res = unloadWagon(state, uiState.selectedUnitId, uiState.pendingUnloadIdx, x, y);
      if (res.ok) {
        if (wagonUnit) unitAudio.playUnitVocal(state, wagonUnit, 'move');
        vfx.spawnBurst(x, y, 'dust');
        addLog(`Unloaded ${UNIT_TYPES[res.unit.type].name} at [${x}, ${y}].`);
        uiState.undoableMove = null;
        uiState.undoableRegimentMarch = null;
      }
      if (wagonUnit) {
        const hasMoreCargo = Array.isArray(wagonUnit.cargo) && wagonUnit.cargo.length > 0;
        const preserveQueue =
          uiState.regimentQueue.length > 0 && uiState.regimentQueue[0] === wagonUnit.id;
        if (hasMoreCargo) {
          // Stay focused on the transport with Action Card open to immediately unload remaining passengers
          selectTile(wagonUnit.x, wagonUnit.y, {
            activateEntity: true,
            openPopover: true,
            preserveRegimentQueue: preserveQueue
          });
          return;
        }
        if (preserveQueue) {
          advanceRegimentQueue();
          return;
        }
        // Keep un-exhausted transport selected (blue move range if unmoved; Action Card if moved)
        selectTile(wagonUnit.x, wagonUnit.y, {
          activateEntity: !wagonUnit.acted,
          openPopover: Boolean(wagonUnit.moved && !wagonUnit.acted)
        });
        return;
      }
      selectTile(x, y, { activateEntity: false, openPopover: false });
      return;
    }
    uiState.pendingUnloadIdx = null;
    uiState.wagonDropTiles = [];
  }

  // 2b. Regiment Multi-Unit Selection & Elastic Rally Mode (DEC-039)
  if (uiState.regimentMode) {
    const tappedUnit = getUnitAt(state, x, y);
    if (tappedUnit && uiState.regimentUnitIds.includes(tappedUnit.id)) {
      // Remove unit from regiment (exits Regiment Mode if last unit is removed)
      uiState.regimentUnitIds = uiState.regimentUnitIds.filter(id => id !== tappedUnit.id);
      uiState.pendingRegimentMarch = null;
      if (uiState.regimentUnitIds.length === 0) {
        clearSelectionModes();
      } else {
        uiState.regimentReachable = getRegimentReachableTiles(state, uiState.regimentUnitIds);
        const anchor = getUnitById(state, uiState.regimentUnitIds[0]);
        if (anchor) uiState.selectedTile = { x: anchor.x, y: anchor.y };
        vfx.addFloatingText(x, y, `Regiment (${uiState.regimentUnitIds.length})`, '#cbd5e1', 0.88);
      }
      syncMovePopupPosition();
      refreshHud();
      return;
    }

    if (tappedUnit && tappedUnit.team === 1) {
      const check = canAddUnitToRegiment(state, uiState.regimentUnitIds, tappedUnit.id);
      if (check.ok) {
        uiState.regimentUnitIds = [...uiState.regimentUnitIds, tappedUnit.id];
        uiState.pendingRegimentMarch = null;
        uiState.regimentReachable = getRegimentReachableTiles(state, uiState.regimentUnitIds);
        unitAudio.playUnitVocal(state, tappedUnit, 'select');
        vfx.addFloatingText(x, y, `+Regiment (${uiState.regimentUnitIds.length})`, '#fde047', 0.92);
        syncMovePopupPosition();
        refreshHud();
        return;
      } else if (!uiState.regimentReachable?.validRallyTiles?.has(`${x},${y}`)) {
        vfx.addFloatingText(x, y, check.reason, '#fca5a5', 0.82);
        addLog(check.reason);
        return;
      }
    }

    const rallyKey = `${x},${y}`;
    if (uiState.regimentReachable && uiState.regimentReachable.validRallyTiles.has(rallyKey)) {
      const plan = uiState.regimentReachable.plans.get(rallyKey);
      if (plan) {
        uiState.pendingMove = null;
        uiState.pendingAttack = null;
        uiState.popoverOpen = false;
        uiState.pendingRegimentMarch = plan;
        if (confirmMoveBtn) {
          confirmMoveBtn.textContent = `✓ March (${plan.moves.length})`;
        }
        syncMovePopupPosition();
        refreshHud();
        return;
      }
    }

    // Tapping outside valid Rally Squares: first cancel staged march preview if open; else exit Regiment Mode
    if (uiState.pendingRegimentMarch) {
      uiState.pendingRegimentMarch = null;
      syncMovePopupPosition();
      refreshHud();
      return;
    }
    clearSelectionModes();
    selectTile(x, y);
    return;
  }

  // 3. Re-tapping an already-selected unit, tower, or threat-previewed enemy:
  //    - Unmoved owned unit: 1st Click = Blue Move Range -> 2nd Click = Red Standing Attack Range ONLY -> 3rd Click = Unselect
  //    - Moved owned unit: clicking off / dismissing its post-move Action Card commits Wait (✓)
  if (uiState.selectedUnitId) {
    const selUnit = getUnitById(state, uiState.selectedUnitId);
    if (selUnit && selUnit.x === x && selUnit.y === y) {
      uiState.selectedTile = { x, y };
      if (selUnit.moved) {
        if (!uiState.popoverOpen) {
          uiState.popoverOpen = true;
          uiState.popoverTab = 'unit';
        } else if (uiState.regimentQueue.length > 0) {
          advanceRegimentQueue({ commitCurrent: true });
          return;
        } else {
          commitMovedUnitsToWait();
          clearSelectionModes();
        }
      } else if (!uiState.standingRangePreview && !uiState.popoverOpen) {
        const sr = getStandingAttackRange(state, selUnit.id, false);
        if (sr) {
          uiState.standingRangePreview = sr;
        } else {
          clearSelectionModes();
        }
      } else {
        clearSelectionModes();
      }
      refreshHud();
      return;
    }
  }
  if (uiState.selectedTowerId) {
    const selTower = getBuildingById(state, uiState.selectedTowerId);
    if (selTower && selTower.x === x && selTower.y === y) {
      uiState.selectedTile = { x, y };
      if (!uiState.popoverOpen) {
        uiState.popoverOpen = true;
        uiState.popoverTab = 'building';
      } else {
        clearSelectionModes();
      }
      refreshHud();
      return;
    }
  }
  if (uiState.threatPreview && uiState.threatPreview.x === x && uiState.threatPreview.y === y) {
    uiState.selectedTile = { x, y };
    if (!uiState.popoverOpen) {
      uiState.popoverOpen = true;
      uiState.popoverTab = uiState.threatPreview.isTower ? 'building' : 'unit';
    } else {
      clearSelectionModes();
    }
    refreshHud();
    return;
  }

  // 4. Stage Attack Confirmation Pill (with exact damage & counterattack forecast!) when tapping a Red Target
  if (uiState.attackTargets.some(t => t.x === x && t.y === y)) {
    const isTower = Boolean(uiState.selectedTowerId);
    const attackerId = isTower ? uiState.selectedTowerId : uiState.selectedUnitId;
    const forecast = previewCombat(state, attackerId, x, y, isTower);
    if (forecast) {
      uiState.pendingMove = null;
      uiState.popoverOpen = false;
      uiState.pendingAttack = {
        attackerId,
        isTower,
        targetX: x,
        targetY: y,
        forecast
      };
      if (confirmAttackBtn) {
        if (forecast.defenderDestroyed) {
          confirmAttackBtn.textContent = `⚔️ Attack (-${forecast.damage} · KO!)`;
        } else if (forecast.counterDamage > 0) {
          confirmAttackBtn.textContent = `⚔️ Attack (-${forecast.damage} / Cntr -${forecast.counterDamage})`;
        } else {
          confirmAttackBtn.textContent = `⚔️ Attack (-${forecast.damage} HP)`;
        }
      }
      syncMovePopupPosition();
      refreshHud();
      return;
    }
  }

  // 5. Stage Move / Combine / Board Wagon Confirmation when tapping a Blue Reachable Square (only in 1st-Click Move view)
  if (
    uiState.selectedUnitId &&
    !uiState.standingRangePreview &&
    uiState.reachable &&
    uiState.reachable.stoppable.has(`${x},${y}`)
  ) {
    const selUnit = getUnitById(state, uiState.selectedUnitId);
    if (selUnit && !(selUnit.x === x && selUnit.y === y)) {
      const path = buildPath(uiState.reachable.parent, x, y);
      const occ = getUnitAt(state, x, y);
      const combinePreview =
        occ && occ.id !== selUnit.id && canCombineUnits(selUnit, occ, state)
          ? previewUnitCombine(selUnit, occ, state)
          : null;

      if (confirmMoveBtn) {
        if (combinePreview) {
          const refTags = [];
          if (combinePreview.refundMeat > 0) refTags.push(`+${combinePreview.refundMeat}🥩`);
          if (combinePreview.refundCoin > 0) refTags.push(`+${combinePreview.refundCoin}🪙`);
          const refSuffix = refTags.length > 0 ? ` (${refTags.join(' ')})` : '';
          confirmMoveBtn.textContent = `🔗 Combine (${combinePreview.sourceHp}+${combinePreview.targetHp} → ${combinePreview.newHp} HP)${refSuffix}`;
        } else if (occ && canUnitBoardTransport(selUnit, occ)) {
          const tName = UNIT_TYPES[occ.type]?.name || 'Transport';
          confirmMoveBtn.textContent = `✓ Board ${tName}`;
        } else {
          confirmMoveBtn.textContent = '✓ Move';
        }
      }

      uiState.pendingAttack = null;
      uiState.popoverOpen = false;
      uiState.pendingMove = {
        unitId: uiState.selectedUnitId,
        toX: x,
        toY: y,
        path,
        combinePreview
      };
      syncMovePopupPosition();
      refreshHud();
      return;
    }
  }

  // 5b. One-Tap Move & Attack Shortcut (DEC-036): tapping an enemy unit or building while an unmoved melee unit
  //     is selected picks the highest-cover reachable adjacent square, draws the Red path + target reticle, and
  //     stages the Move & Attack confirmation pill with exact damage/counter forecast.
  if (uiState.selectedUnitId && !uiState.standingRangePreview) {
    const selUnit = getUnitById(state, uiState.selectedUnitId);
    if (selUnit && selUnit.team === 1 && !selUnit.moved && !selUnit.acted) {
      const approach = findBestMoveAndAttackApproach(state, selUnit.id, x, y);
      if (approach) {
        const fc = approach.forecast;
        uiState.pendingMove = null;
        uiState.popoverOpen = false;
        uiState.pendingAttack = {
          attackerId: selUnit.id,
          isTower: false,
          targetX: x,
          targetY: y,
          forecast: fc,
          moveToX: approach.moveX,
          moveToY: approach.moveY,
          path: approach.path
        };
        if (confirmAttackBtn) {
          if (fc.defenderDestroyed) {
            confirmAttackBtn.textContent = `⚔️ Move & Attack (-${fc.damage} · KO!)`;
          } else if (fc.counterDamage > 0) {
            confirmAttackBtn.textContent = `⚔️ Move & Attack (-${fc.damage} / Cntr -${fc.counterDamage})`;
          } else {
            confirmAttackBtn.textContent = `⚔️ Move & Attack (-${fc.damage} HP)`;
          }
        }
        syncMovePopupPosition();
        refreshHud();
        return;
      }
    }
  }

  // 5c. Post-March Regiment Action Queue (DEC-039 Option 3A): clicking off the focused queued unit
  //     commits Wait on that unit (preserving DEC-032) and automatically advances to the next queued unit!
  if (uiState.regimentQueue.length > 0) {
    advanceRegimentQueue({ commitCurrent: true });
    return;
  }

  // 6. Tapping an already-open tile while its popover is open toggles the popover closed (and commits Wait if unit moved)
  if (
    uiState.popoverOpen &&
    uiState.selectedTile.x === x &&
    uiState.selectedTile.y === y
  ) {
    commitMovedUnitsToWait();
    clearSelectionModes();
    refreshHud();
    return;
  }

  // 7. Clicking off onto any other tile: commit Wait if a moved unit was active, and select the tapped tile
  const hadActiveSelection = Boolean(
    uiState.selectedUnitId || uiState.selectedTowerId || uiState.threatPreview || uiState.standingRangePreview
  );
  commitMovedUnitsToWait();
  const { visibleUnits } = computeVisibility(state, 1);
  const tappedUnit = getUnitAt(state, x, y);
  const visTappedUnit =
    tappedUnit && (tappedUnit.team === 1 || visibleUnits.has(tappedUnit.id)) ? tappedUnit : null;
  const tappedBldg = getBuildingAt(state, x, y);
  const isEmptyTile = !visTappedUnit && !tappedBldg;

  selectTile(x, y, {
    activateEntity: true,
    openPopover: hadActiveSelection && isEmptyTile ? false : 'auto'
  });
}

// Multi-Touch Pinch-to-Zoom, 1-Finger Drag-to-Pan, Long-Press Regiment Trigger & Desktop Wheel / Drag Controls
const LONG_PRESS_MS = 400;
const LONG_PRESS_MOVE_LIMIT_PX = 10;
let longPressTimer = null;
let longPressTriggered = false;

function cancelLongPressTimer() {
  if (longPressTimer !== null) {
    clearTimeout(longPressTimer);
    longPressTimer = null;
  }
}

function handleBoardLongPress(clientX, clientY) {
  if (!state || aiPlaybackRunning || state.winner || state.activeTeam !== 1 || vfx.isBusy || battleTheater.isActive) return;
  if (uiState.wallBuildMode || menuDrawerEl?.classList.contains('open')) return;
  const { x, y } = renderer.clientToGrid(clientX, clientY, state.size);
  const unit = getUnitAt(state, x, y);
  if (!unit || unit.team !== 1) return;
  if (uiState.regimentMode) return;
  if (enterRegimentMode(unit.id)) {
    longPressTriggered = true;
    try {
      navigator.vibrate?.(18);
    } catch (_) {}
  }
}

function scheduleLongPress(clientX, clientY) {
  cancelLongPressTimer();
  longPressTriggered = false;
  longPressTimer = setTimeout(() => {
    longPressTimer = null;
    handleBoardLongPress(clientX, clientY);
  }, LONG_PRESS_MS);
}

let lastTouchTs = 0;
let gestureMultitouch = false;
let touchDragDist = 0;
let lastTouchX = 0;
let lastTouchY = 0;
let prevPinchDist = 0;
let prevPinchMidX = 0;
let prevPinchMidY = 0;

canvas.addEventListener(
  'touchstart',
  e => {
    lastTouchTs = performance.now();
    if (e.touches.length >= 2) {
      e.preventDefault();
      cancelLongPressTimer();
      gestureMultitouch = true;
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      prevPinchDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      prevPinchMidX = (t0.clientX + t1.clientX) / 2;
      prevPinchMidY = (t0.clientY + t1.clientY) / 2;
    } else if (e.touches.length === 1) {
      gestureMultitouch = false;
      touchDragDist = 0;
      lastTouchX = e.touches[0].clientX;
      lastTouchY = e.touches[0].clientY;
      scheduleLongPress(lastTouchX, lastTouchY);
    }
  },
  { passive: false }
);

canvas.addEventListener(
  'touchmove',
  e => {
    lastTouchTs = performance.now();
    e.preventDefault();
    if (!state) return;

    if (e.touches.length >= 2) {
      cancelLongPressTimer();
      gestureMultitouch = true;
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;

      if (prevPinchDist > 8) {
        renderer.panByCssPixels(midX - prevPinchMidX, midY - prevPinchMidY);
        const rect = canvas.getBoundingClientRect();
        const nx = rect.width > 0 ? Math.min(1, Math.max(0, (midX - rect.left) / rect.width)) : 0.5;
        const ny = rect.height > 0 ? Math.min(1, Math.max(0, (midY - rect.top) / rect.height)) : 0.5;
        const stepScale = dist / prevPinchDist;
        renderer.zoomAtNormalized(renderer.camera.zoom * stepScale, nx, ny);
        updateZoomReadout();
        syncMovePopupPosition();
      }
      prevPinchDist = dist;
      prevPinchMidX = midX;
      prevPinchMidY = midY;
    } else if (e.touches.length === 1 && !gestureMultitouch) {
      const t0 = e.touches[0];
      const dx = t0.clientX - lastTouchX;
      const dy = t0.clientY - lastTouchY;
      touchDragDist += Math.hypot(dx, dy);
      lastTouchX = t0.clientX;
      lastTouchY = t0.clientY;
      if (touchDragDist > LONG_PRESS_MOVE_LIMIT_PX) {
        cancelLongPressTimer();
      }
      if (touchDragDist > 6) {
        renderer.panByCssPixels(dx, dy);
        syncMovePopupPosition();
      }
    }
  },
  { passive: false }
);

canvas.addEventListener(
  'touchend',
  e => {
    lastTouchTs = performance.now();
    cancelLongPressTimer();
    if (e.touches.length === 0) {
      if (longPressTriggered) {
        longPressTriggered = false;
      } else if (!gestureMultitouch && touchDragDist < 10) {
        handleBoardTap(lastTouchX, lastTouchY);
      }
      gestureMultitouch = false;
      prevPinchDist = 0;
    } else if (e.touches.length === 1) {
      lastTouchX = e.touches[0].clientX;
      lastTouchY = e.touches[0].clientY;
    }
  },
  { passive: false }
);

canvas.addEventListener('touchcancel', () => {
  cancelLongPressTimer();
  longPressTriggered = false;
  gestureMultitouch = false;
});

let mouseDown = false;
let mouseDragDist = 0;
let lastMouseX = 0;
let lastMouseY = 0;

canvas.addEventListener('mousedown', e => {
  if (performance.now() - lastTouchTs < 500 || e.button !== 0) return;
  mouseDown = true;
  mouseDragDist = 0;
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
  scheduleLongPress(lastMouseX, lastMouseY);
});

window.addEventListener('mousemove', e => {
  if (performance.now() - lastTouchTs < 500 || !state) return;
  if (mouseDown) {
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    mouseDragDist += Math.hypot(dx, dy);
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    if (mouseDragDist > LONG_PRESS_MOVE_LIMIT_PX) {
      cancelLongPressTimer();
    }
    if (mouseDragDist > 5) {
      renderer.panByCssPixels(dx, dy);
      syncMovePopupPosition();
    }
    return;
  }

  if (e.target !== canvas) return;
  const pt = renderer.clientToGrid(e.clientX, e.clientY, state.size);
  uiState.hoverTile = pt;
  uiState.hoverForecast = null;

  if (uiState.attackTargets.some(t => t.x === pt.x && t.y === pt.y)) {
    if (uiState.selectedUnitId) {
      uiState.hoverForecast = previewCombat(state, uiState.selectedUnitId, pt.x, pt.y, false);
    } else if (uiState.selectedTowerId) {
      uiState.hoverForecast = previewCombat(state, uiState.selectedTowerId, pt.x, pt.y, true);
    }
  }
});

window.addEventListener('mouseup', e => {
  cancelLongPressTimer();
  if (!mouseDown) return;
  mouseDown = false;
  if (performance.now() - lastTouchTs < 500) return;
  if (longPressTriggered) {
    longPressTriggered = false;
    return;
  }
  if (mouseDragDist < 8 && e.target === canvas) {
    handleBoardTap(e.clientX, e.clientY);
  }
});

canvas.addEventListener('mouseleave', () => {
  uiState.hoverTile = null;
  uiState.hoverForecast = null;
});

canvas.addEventListener(
  'wheel',
  e => {
    if (!state) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const nx = rect.width > 0 ? Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) : 0.5;
    const ny = rect.height > 0 ? Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)) : 0.5;
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    renderer.zoomAtNormalized(renderer.camera.zoom * factor, nx, ny);
    updateZoomReadout();
    syncMovePopupPosition();
  },
  { passive: false }
);

function fitEntireMap() {
  if (!state) return;
  renderer.resetCamera(state.size, null, 1.0);
  updateZoomReadout();
  syncMovePopupPosition();
}

document.getElementById('zoomInBtn')?.addEventListener('click', () => {
  if (!state) return;
  renderer.zoomAtNormalized(renderer.camera.zoom * 1.3, 0.5, 0.5);
  updateZoomReadout();
  syncMovePopupPosition();
});

document.getElementById('zoomOutBtn')?.addEventListener('click', () => {
  if (!state) return;
  renderer.zoomAtNormalized(renderer.camera.zoom / 1.3, 0.5, 0.5);
  updateZoomReadout();
  syncMovePopupPosition();
});

document.getElementById('zoomFitBtn')?.addEventListener('click', fitEntireMap);
document.getElementById('drawerFitMapBtn')?.addEventListener('click', () => {
  closeMenuDrawer();
  document.getElementById('settingsModal')?.classList.remove('open');
  fitEntireMap();
});

// ==================== TOP & BOTTOM BANNERS + QUADRANT POPOVER ====================
function refreshHud() {
  if (!state) return;
  const p1 = state.players[1];
  const fac = FACTIONS[p1.faction];
  const income = getProjectedIncome(state, 1);
  const pop = getPopulationStatus(state, 1);

  const portraitEl = document.getElementById('hudCommanderPortrait');
  if (portraitEl) portraitEl.src = `./assets/sprites/${fac.portrait}`;
  const portraitWrap = document.getElementById('factionPortraitWrap');
  if (portraitWrap) portraitWrap.title = `${fac.name} (${fac.commander}) · Day ${state.day}`;

  const dayBadgeEl = document.getElementById('hudDayBadge');
  if (dayBadgeEl) dayBadgeEl.textContent = `D${state.day}`;

  document.getElementById('resMeat').textContent = p1.resources.meat;
  document.getElementById('resWood').textContent = p1.resources.wood;
  document.getElementById('resCoin').textContent = p1.resources.coin;
  document.getElementById('incMeat').textContent = `(+${income.meat}/d)`;
  document.getElementById('incWood').textContent = `(+${income.wood}/d)`;
  document.getElementById('incCoin').textContent = `(+${income.coin}/d)`;

  const resPopEl = document.getElementById('resPop');
  const popChipEl = document.getElementById('popChip');
  if (resPopEl) resPopEl.textContent = `${pop.current}/${pop.cap}`;
  if (popChipEl) {
    popChipEl.classList.toggle('at-cap', pop.atCap && !pop.overCap);
    popChipEl.classList.toggle('over-cap', pop.overCap);
  }

  // Wall Blueprint Mode Top Pill (DEC-043: root-tile anchored + live step-back preview)
  const wallBannerEl = document.getElementById('wallPaintBanner');
  if (wallBannerEl) {
    const wc = getEffectiveBuildingCost(state, 1, 'wall');
    const wallTextEl = document.getElementById('wallPaintText');
    const undoBtn = document.getElementById('undoWallBlueprintBtn');
    const confirmBtn = document.getElementById('confirmWallBlueprintBtn');
    const count = uiState.wallBlueprintTiles.length;
    const days = getWallBlueprintBuildDays(count);
    if (uiState.wallBuildMode && uiState.wallBuilderUnitId && count > 0) {
      uiState.wallStepBackPreview = resolveWallBuilderStepBackTile(
        state,
        uiState.wallBuilderUnitId,
        uiState.wallBlueprintTiles
      );
    } else {
      uiState.wallStepBackPreview = null;
    }
    const hasExit = Boolean(uiState.wallStepBackPreview);
    if (wallTextEl) {
      if (count > 0 && !hasExit) {
        wallTextEl.textContent = '⚠️ No open square for Villager to step back — undo or trim a tile';
      } else if (count === 0) {
        wallTextEl.textContent = `🧱 Wall Blueprint (${wc.wood}🪵 ${wc.coin}🪙/tile)`;
      } else {
        wallTextEl.textContent = `🧱 Wall Blueprint: ${count} tile${count > 1 ? 's' : ''} · ${count * wc.wood}🪵 ${
          count * wc.coin
        }🪙 · ${days}d`;
      }
    }
    if (undoBtn) {
      undoBtn.style.display = count > 1 ? 'inline-flex' : 'none';
    }
    if (confirmBtn) {
      confirmBtn.disabled = count === 0 || !hasExit;
      confirmBtn.textContent = count > 0 ? `✓ Build (${count} · ${days}d)` : '✓ Build';
    }
    wallBannerEl.classList.toggle('open', Boolean(uiState.wallBuildMode));
  }

  // Bottom-of-Map Over-Capacity 1-Turn Grace / Mandatory Sacrifice Banner
  const popBannerEl = document.getElementById('popCapBanner');
  const popBannerIconEl = document.getElementById('popCapBannerIcon');
  const popBannerTextEl = document.getElementById('popCapBannerText');
  if (popBannerEl && popBannerIconEl && popBannerTextEl) {
    if (!state.winner && pop.mustSacrifice) {
      popBannerEl.className = 'pop-cap-banner open mandatory';
      popBannerIconEl.textContent = '🔥';
      popBannerTextEl.textContent = `Over Capacity (${pop.current}/${pop.cap}) — Tap units to Sacrifice ${pop.deficit} to begin your turn!`;
    } else if (!state.winner && pop.overCap) {
      popBannerEl.className = 'pop-cap-banner open grace';
      popBannerIconEl.textContent = '⚠️';
      popBannerTextEl.textContent = `Population Over Capacity (${pop.current}/${pop.cap}) — 1 Turn Grace: Build Houses (+5) or Towns (+3)!`;
    } else {
      popBannerEl.className = 'pop-cap-banner';
    }
  }

  const myTurn = state.activeTeam === 1 && !aiPlaybackRunning && !state.winner;
  const mustSac = myTurn && pop.mustSacrifice;

  // Next Idle Civilian & Next Idle Military Buttons
  const availCiv = getAvailablePlayerUnits('civilian');
  const availMil = getAvailablePlayerUnits('military');
  const nextCivBtn = document.getElementById('nextCivBtn');
  if (nextCivBtn) {
    nextCivBtn.textContent = `Next Civilian (${availCiv.length})`;
    nextCivBtn.disabled = !myTurn || mustSac || availCiv.length === 0;
  }
  const nextMilBtn = document.getElementById('nextMilBtn');
  if (nextMilBtn) {
    nextMilBtn.textContent = `Next Military (${availMil.length})`;
    nextMilBtn.disabled = !myTurn || mustSac || availMil.length === 0;
  }

  // Commander Power Button
  const powerBtn = document.getElementById('powerBtn');
  if (p1.meleeBoostActive || p1.costDiscountActive) {
    powerBtn.textContent = `⚡ ${fac.powerName}: ON`;
    powerBtn.disabled = true;
  } else if (p1.powerCooldown === 0) {
    powerBtn.textContent = `⚡ ${fac.powerName}`;
    powerBtn.disabled = !myTurn || mustSac;
  } else {
    powerBtn.textContent = `⚡ ${fac.powerName} (${p1.powerCooldown}d)`;
    powerBtn.disabled = true;
  }
  powerBtn.title = `${fac.powerName} (7-turn cooldown): ${fac.powerDesc}`;

  // End Turn Button
  const endTurnBtn = document.getElementById('endTurnBtn');
  if (aiPlaybackRunning || state.activeTeam === 2) {
    endTurnBtn.textContent = 'AI Turn...';
    endTurnBtn.disabled = true;
  } else if (mustSac) {
    endTurnBtn.textContent = `Sacrifice ${pop.deficit}`;
    endTurnBtn.disabled = true;
  } else {
    endTurnBtn.textContent = 'End Turn';
    endTurnBtn.disabled = !myTurn || !canEndTurn(state, 1).ok;
  }

  // Grand Academy / Research Scrolls HUD Chip (always visible to the left of Pop ratio so buttons never shift)
  const acChipEl = document.getElementById('academyHudChip');
  const acChipIconEl = document.getElementById('academyHudChipIcon');
  const acChipLabelEl = document.getElementById('academyHudChipLabel');
  if (acChipEl && acChipIconEl && acChipLabelEl) {
    const acSt = getGrandAcademyStatus(state, 1);
    const isLocked = !acSt.standing && !acSt.underConstruction && !acSt.destroyed;
    acChipEl.style.display = '';
    acChipEl.classList.toggle('is-locked', isLocked);
    acChipEl.classList.toggle('is-building', Boolean(acSt.underConstruction));
    acChipEl.classList.toggle('is-researching', Boolean(acSt.standing && acSt.active));
    acChipEl.classList.toggle('is-burned', Boolean(acSt.destroyed));
    if (!isLocked && uiState.scrollsHintOpen) {
      uiState.scrollsHintOpen = false;
    }
    if (isLocked) {
      acChipIconEl.textContent = '📜';
      acChipLabelEl.textContent = '0';
      acChipEl.title = 'Research Scrolls (Locked) — Tap to see how to unlock';
    } else if (acSt.destroyed) {
      acChipIconEl.textContent = '🔥';
      acChipLabelEl.textContent = '0';
      acChipEl.title = 'Grand Academy Destroyed — Click to view kept research';
    } else if (acSt.underConstruction) {
      acChipIconEl.textContent = '📜';
      acChipLabelEl.textContent = '1d';
      acChipEl.title = 'Grand Academy under construction (+1 Scroll next turn)';
    } else if (acSt.active) {
      const aNode = RESEARCH_TREE[acSt.active.id];
      acChipIconEl.textContent = '📜';
      acChipLabelEl.textContent = String(acSt.scrolls);
      acChipEl.title = `Researching ${aNode ? aNode.name : ''} (${acSt.active.daysLeft}d left) · ${acSt.scrolls} Scroll${acSt.scrolls === 1 ? '' : 's'}`;
    } else if (acSt.standing) {
      acChipIconEl.textContent = '📜';
      acChipLabelEl.textContent = String(acSt.scrolls);
      acChipEl.title = `Grand Academy · ${acSt.scrolls} Scroll${acSt.scrolls === 1 ? '' : 's'} (Next in ${acSt.daysUntilScroll}d)`;
    }
  }

  renderTopTerrainBar();
  renderUnitQuickPill(myTurn);
  renderTilePopover(myTurn);
  renderPopRosterPopover(myTurn);
  syncMovePopupPosition();
  if (academyModalEl && academyModalEl.classList.contains('open')) {
    renderAcademyModal();
  }
}

const popRosterCursors = {};

function focusNextIdleRosterType(rowKey) {
  if (!state || state.activeTeam !== 1 || aiPlaybackRunning || state.winner) return;
  if (isMandatorySacrificeActive(state, 1)) return;
  commitMovedUnitsToWait();
  const row = getPopulationRoster(state, 1).find(r => r.key === rowKey);
  if (!row || !Array.isArray(row.idleTargets) || row.idleTargets.length === 0) {
    uiState.popRosterOpen = false;
    refreshHud();
    return;
  }

  closeMenuDrawer();
  uiState.popRosterOpen = false;
  uiState.wallBuildMode = false;
  uiState.wallBuilderUnitId = null;
  uiState.wallBlueprintTiles = [];
  uiState.wallValidTiles = null;

  const list = row.idleTargets;
  const activeEntityId = row.kind === 'building' ? uiState.selectedTowerId : uiState.selectedUnitId;
  let pickIdx = 0;
  const curIdx = list.findIndex(t => t.id === activeEntityId);
  if (curIdx >= 0) {
    pickIdx = (curIdx + 1) % list.length;
  } else {
    pickIdx = (popRosterCursors[rowKey] || 0) % list.length;
  }
  popRosterCursors[rowKey] = pickIdx + 1;

  const target = list[pickIdx];
  const minFocusZoom = getDefaultGameplayZoom(state.size);
  const focusZoom = Math.max(renderer.camera.zoom, minFocusZoom);
  const now = performance.now();
  uiState.focusPulse = {
    x: target.x,
    y: target.y,
    start: now,
    until: now + 1150
  };
  renderer.animateToTile(target.x, target.y, focusZoom, 260);
  updateZoomReadout();
  selectTile(target.x, target.y, { activateEntity: true, openPopover: 'auto' });
}

function renderPopRosterPopover(myTurn) {
  if (!popRosterPopoverEl || !popRosterListEl || !state) return;
  if (!uiState.popRosterOpen || state.winner) {
    popRosterPopoverEl.classList.remove('open');
    return;
  }

  const p1 = state.players[1];
  const fac = FACTIONS[p1.faction];
  const pop = getPopulationStatus(state, 1);
  const mustSac = myTurn && pop.mustSacrifice;
  const rows = getPopulationRoster(state, 1);

  if (popRosterTitleEl) {
    popRosterTitleEl.textContent = `Army Roster · ${pop.current}/${pop.cap} Pop`;
  }

  if (rows.length === 0) {
    popRosterListEl.innerHTML = `<div class="pop-roster-empty">No active units or Guard Towers.</div>`;
    return;
  }

  popRosterListEl.innerHTML = rows
    .map(row => {
      const hasIdle = row.idle > 0;
      const canJump = Boolean(myTurn && !mustSac && hasIdle && row.idleTargets.length > 0);
      const spriteSrc =
        row.kind === 'building'
          ? `./assets/sprites/building_${fac.spritePrefix}_${row.key}.png`
          : row.key === 'donkey'
          ? `./assets/sprites/npc_trading_donkey.png?v=${BUILD_ASSET_VERSION}`
          : getResolvedUnitSpriteSrc(p1.faction, row.key, 1);
      const innerHtml = `
        <span class="pop-roster-left">
          <img class="pop-roster-thumb" src="${spriteSrc}" alt="${escapeHtml(row.label)}" />
          <span class="pop-roster-meta">
            <span class="pop-roster-name" style="display:block;">${escapeHtml(row.label)}</span>
            <span class="pop-roster-sub ${hasIdle ? 'has-idle' : ''}" style="display:block;">${escapeHtml(row.subtitle)}</span>
          </span>
        </span>
        <span class="pop-roster-ratio ${hasIdle ? 'has-idle' : ''}" title="${row.idle} idle / unused : ${row.used} occupied / used">
          <span class="ratio-idle">${row.idle}</span><span class="ratio-sep">:</span><span class="ratio-used">${row.used}</span>
        </span>
      `;
      if (canJump) {
        return `<button type="button" class="pop-roster-row is-jumpable" data-roster-jump="${escapeHtml(row.key)}" title="Tap to select next idle ${escapeHtml(row.label)}">${innerHtml}</button>`;
      }
      return `<div class="pop-roster-row">${innerHtml}</div>`;
    })
    .join('');

  popRosterListEl.querySelectorAll('[data-roster-jump]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      focusNextIdleRosterType(btn.dataset.rosterJump);
    });
  });
}

function renderTopTerrainBar() {
  const { x, y } = uiState.selectedTile;
  const tDef = TERRAIN_TYPES[state.grid[y][x]] || TERRAIN_TYPES.prairie;
  const exhaustOn = state.resourceExhaustion !== false;

  let headBadges = '';
  if (tDef.resource) {
    const resName = tDef.resource.charAt(0).toUpperCase() + tDef.resource.slice(1);
    const yieldBadge = `<span class="stat-pill stat-pill-yield">+1 ${resName}/d</span>`;
    let stockBadge = '';
    if (exhaustOn) {
      const left = getTileCharges(state, x, y);
      const stockCls = left <= 3 ? 'stat-pill-stock-low' : 'stat-pill-stock';
      stockBadge = `<span class="stat-pill ${stockCls}">${left}/${MAX_RESOURCE_CHARGES} Left</span>`;
    } else {
      stockBadge = `<span class="stat-pill stat-pill-stock">∞ Left</span>`;
    }
    headBadges = `${yieldBadge}${stockBadge}`;
  } else if (tDef.isBaby) {
    const daysLeft = getBabyTurnsLeft(state, x, y);
    headBadges = `<span class="stat-pill stat-pill-baby">🌱 Matures in ${daysLeft}d</span>`;
  } else if (tDef.id === 'mountain_plain') {
    headBadges = `<span class="stat-pill">No Ore</span>`;
  } else if (tDef.id === 'town_site') {
    headBadges = `<span class="stat-pill">Town Site</span>`;
  }

  const siegeMoveText = Number.isFinite(tDef.moveCost.siege)
    ? `Siege ${tDef.moveCost.siege}`
    : 'No Siege';
  const visionTag =
    tDef.visionBonus > 0
      ? `<span class="stat-pill" style="color:var(--accent-gold-bright);">+${tDef.visionBonus} Sight</span>`
      : '';
  const stealthTag = tDef.stealth ? `<span class="stat-pill">Stealth</span>` : '';

  const stripEl = document.getElementById('terrainSummary');
  if (stripEl) {
    const tSprite = getTerrainSpriteFilename(tDef.id, state.matchConfig?.seed || 1, x, y, state.tileVariants);
    stripEl.innerHTML = `
      <img class="top-terrain-thumb" src="./assets/sprites/${tSprite}?v=${BUILD_ASSET_VERSION}" alt="${escapeHtml(tDef.name)}" />
      <div class="top-terrain-body">
        <div class="top-terrain-head">
          <span class="top-terrain-name">${escapeHtml(tDef.name)}</span>
          ${headBadges}
        </div>
        <div class="top-terrain-pills">
          <span class="stat-pill">Cover: ${'★'.repeat(tDef.stars) || '0★'}</span>
          <span class="stat-pill">Foot ${tDef.moveCost.soldier} · Mount ${tDef.moveCost.stable} · ${siegeMoveText}</span>
          ${visionTag}
          ${stealthTag}
        </div>
      </div>
    `;
  }
}

function renderUnitQuickPill(myTurn) {
  if (!unitQuickPillEl || !state) return;

  // DEC-039A: Regiment Selection Mode Quick Pill
  if (myTurn && uiState.regimentMode && uiState.regimentUnitIds.length > 0) {
    const anchor = getUnitById(state, uiState.regimentUnitIds[0]);
    const count = uiState.regimentUnitIds.length;
    const minMove = uiState.regimentReachable ? uiState.regimentReachable.minMove : 0;
    if (anchor && quickPillThumbEl) {
      const fObj = FACTIONS[anchor.faction];
      quickPillThumbEl.src = `./assets/sprites/${getUnitSpriteFilename(fObj.id, anchor.type)}`;
      quickPillThumbEl.alt = 'Regiment Leader';
    }
    if (quickPillTitleEl) {
      quickPillTitleEl.textContent = `⚔️ Regiment (${count}/${MAX_REGIMENT_SIZE}) · Move ${minMove}`;
    }
    if (quickPillSubEl) {
      quickPillSubEl.textContent =
        count < 2
          ? 'Tap nearby idle units to add · or tap blue Rally tile'
          : 'Tap units to add/remove · Tap blue Rally Square to march';
      quickPillSubEl.style.color = '#fde047';
    }
    if (quickPillGroupBtn) quickPillGroupBtn.style.display = 'none';
    if (quickPillBldgBtn) quickPillBldgBtn.style.display = 'none';
    if (quickPillUndoBtn) quickPillUndoBtn.style.display = 'none';
    if (quickPillWaitBtn) quickPillWaitBtn.style.display = 'none';
    if (quickPillActionsBtn) quickPillActionsBtn.style.display = 'none';
    return;
  }

  // DEC-039B: Pure Cross-Map March Undo-Only Banner (after all regiment units arrived & waited with no enemy reveal)
  if (
    myTurn &&
    !uiState.selectedUnitId &&
    !uiState.selectedTowerId &&
    !uiState.threatPreview &&
    uiState.regimentQueue.length === 0 &&
    uiState.undoableRegimentMarch &&
    !uiState.undoableRegimentMarch.revealedNewEnemy
  ) {
    const recs = uiState.undoableRegimentMarch.undoRecords || [];
    const lead = recs.length > 0 ? getUnitById(state, recs[0].unitId) : null;
    if (lead && quickPillThumbEl) {
      const fObj = FACTIONS[lead.faction];
      quickPillThumbEl.src = `./assets/sprites/${getUnitSpriteFilename(fObj.id, lead.type)}`;
      quickPillThumbEl.alt = 'Regiment';
    }
    if (quickPillTitleEl) {
      quickPillTitleEl.textContent = `⚔️ Regiment Marched (${recs.length})`;
    }
    if (quickPillSubEl) {
      quickPillSubEl.textContent = 'All units positioned & waited · Tap Undo to revert';
      quickPillSubEl.style.color = '#7dd3fc';
    }
    if (quickPillGroupBtn) quickPillGroupBtn.style.display = 'none';
    if (quickPillBldgBtn) quickPillBldgBtn.style.display = 'none';
    if (quickPillUndoBtn) {
      quickPillUndoBtn.textContent = '↩️ Undo March';
      quickPillUndoBtn.style.display = 'inline-flex';
    }
    if (quickPillWaitBtn) quickPillWaitBtn.style.display = 'none';
    if (quickPillActionsBtn) quickPillActionsBtn.style.display = 'none';
    return;
  }

  if (quickPillActionsBtn) quickPillActionsBtn.style.display = 'inline-flex';

  const activeUnit =
    myTurn && uiState.selectedUnitId ? getUnitById(state, uiState.selectedUnitId) : null;
  const activeTower =
    myTurn && !activeUnit && uiState.selectedTowerId
      ? getBuildingById(state, uiState.selectedTowerId)
      : null;

  if (activeUnit && activeUnit.team === 1 && !activeUnit.acted) {
    const uDef = UNIT_TYPES[activeUnit.type];
    const fObj = FACTIONS[activeUnit.faction];
    const bldgHere = getBuildingAt(state, activeUnit.x, activeUnit.y);
    const repairInfo =
      activeUnit.type === 'villager' ? getRepairableBuildingForVillager(state, activeUnit.id) : null;
    const harvestOpt =
      activeUnit.type === 'villager' ? getVillagerHarvestOption(state, activeUnit.id) : null;
    const targetsCount = uiState.attackTargets ? uiState.attackTargets.length : 0;

    if (quickPillThumbEl) {
      quickPillThumbEl.src = getResolvedUnitSpriteSrc(fObj.id, activeUnit.type, activeUnit.team);
      quickPillThumbEl.alt = uDef.name;
    }
    if (quickPillTitleEl) {
      const qTotal = uiState.regimentQueueTotal || 0;
      const qRem = uiState.regimentQueue.length;
      const qPrefix =
        qRem > 0 && uiState.regimentQueue[0] === activeUnit.id && qTotal > 1
          ? `[${qTotal - qRem + 1}/${qTotal}] `
          : '';
      quickPillTitleEl.textContent = `${qPrefix}${uDef.name} · ${activeUnit.hp} HP`;
    }
    if (quickPillSubEl) {
      const exhaustOn = state.resourceExhaustion !== false;
      const chargeSuffix =
        exhaustOn && TERRAIN_TYPES[state.grid[activeUnit.y][activeUnit.x]]?.resource
          ? ` (${getTileCharges(state, activeUnit.x, activeUnit.y)}/${MAX_RESOURCE_CHARGES})`
          : '';
      let subText = '';
      let subColor = '#86efac';
      if (uiState.standingRangePreview) {
        const sr = uiState.standingRangePreview;
        const rText =
          sr.minRange === sr.maxRange
            ? `${sr.maxRange} (Adjacent Only)`
            : `${sr.minRange}–${sr.maxRange}${sr.minRange > 1 ? ` · Blind: ${sr.minRange - 1}` : ''}`;
        subText =
          targetsCount > 0
            ? `🎯 Range ${rText} · ${targetsCount} target${targetsCount > 1 ? 's' : ''}`
            : `🎯 Attack Range ${rText} (Current Spot)`;
        subColor = '#fca5a5';
      } else if (repairInfo) {
        subText = `🔧 Repair ${BUILDING_TYPES[repairInfo.building.type].name} (${repairInfo.building.hp}/${repairInfo.maxHp} HP)`;
        subColor = '#7dd3fc';
      } else if (harvestOpt && activeUnit.harvesting) {
        subText = `${harvestOpt.icon} ${harvestOpt.actionLabel}: +1 ${harvestOpt.resourceLabel}/turn${chargeSuffix} · ✓ Wait stops`;
      } else if (harvestOpt && !activeUnit.harvesting) {
        subText = `Idle on ${harvestOpt.terrainName}${chargeSuffix} · Tap ${harvestOpt.actionLabel} ▴`;
        subColor = '#fde68a';
      } else if (targetsCount > 0) {
        subText = `⚔️ ${targetsCount} target${targetsCount > 1 ? 's' : ''} in range`;
        subColor = '#fca5a5';
      } else if (activeUnit.type === 'wagon' && activeUnit.cargo.length > 0) {
        subText = `🐴 Carrying ${activeUnit.cargo.length}/2`;
      } else if (activeUnit.moved) {
        subText = 'Moved · Choose action';
      } else if (uDef.maxRange > 0 && uDef.power > 0) {
        subText = `Move ${uDef.move} · Hold to Group · Tap again for Range`;
      } else {
        subText = `Move ${uDef.move} · Tap cyan tile · Hold to Group`;
      }
      quickPillSubEl.textContent = subText;
      quickPillSubEl.style.color = subColor;
    }

    if (quickPillGroupBtn) {
      const canGroup = Boolean(
        !activeUnit.moved &&
          !activeUnit.acted &&
          !activeUnit.buildingTargetId &&
          !UNIT_TYPES[activeUnit.type]?.automated &&
          uiState.regimentQueue.length === 0
      );
      quickPillGroupBtn.style.display = canGroup ? 'inline-flex' : 'none';
    }
    if (quickPillUndoBtn) {
      const canSingleUndo = Boolean(
        activeUnit.moved &&
          !activeUnit.acted &&
          uiState.undoableMove &&
          uiState.undoableMove.unitId === activeUnit.id &&
          !uiState.undoableMove.revealedNewEnemy
      );
      const canRegUndo = Boolean(
        uiState.regimentQueue.length > 0 &&
          uiState.undoableRegimentMarch &&
          !uiState.undoableRegimentMarch.revealedNewEnemy
      );
      quickPillUndoBtn.textContent = canRegUndo ? '↩️ Undo March' : '↩️ Undo';
      quickPillUndoBtn.style.display = canSingleUndo || canRegUndo ? 'inline-flex' : 'none';
    }
    if (quickPillWaitBtn) {
      quickPillWaitBtn.style.display = 'inline-flex';
    }
    if (quickPillBldgBtn) {
      const showBldgShortcut = Boolean(
        bldgHere &&
          bldgHere.team === 1 &&
          !bldgHere.underConstruction &&
          ['hq', 'town', 'barracks', 'stables', 'workshop'].includes(bldgHere.type)
      );
      if (showBldgShortcut) {
        const shortLabels = {
          hq: 'HQ',
          town: 'Town',
          barracks: 'Barracks',
          stables: 'Stables',
          workshop: 'Shop'
        };
        quickPillBldgBtn.textContent = `🏛️ ${shortLabels[bldgHere.type] || 'Bldg'}`;
        quickPillBldgBtn.style.display = 'inline-flex';
      } else {
        quickPillBldgBtn.style.display = 'none';
      }
    }
    if (quickPillActionsBtn) {
      quickPillActionsBtn.textContent = repairInfo
        ? '🔧 Repair ▴'
        : harvestOpt && !activeUnit.harvesting
        ? `${harvestOpt.icon} ${harvestOpt.actionLabel} ▴`
        : 'Actions ▴';
    }
    return;
  }

  if (activeTower && activeTower.team === 1 && (uiState.attackTargets.length > 0 || uiState.standingRangePreview)) {
    const fObj = FACTIONS[activeTower.faction];
    const bDef = BUILDING_TYPES.tower;
    const targetsCount = uiState.attackTargets.length;
    if (quickPillThumbEl) {
      quickPillThumbEl.src = `./assets/sprites/building_${fObj.spritePrefix}_tower.png`;
      quickPillThumbEl.alt = bDef.name;
    }
    if (quickPillTitleEl) {
      quickPillTitleEl.textContent = `${bDef.name} · ${activeTower.hp} HP`;
    }
    if (quickPillSubEl) {
      quickPillSubEl.textContent =
        targetsCount > 0
          ? `🎯 ${targetsCount} target${targetsCount > 1 ? 's' : ''} — Tap red tile`
          : `🎯 Attack Range ${bDef.minRange}–${bDef.maxRange} · No enemies in range`;
      quickPillSubEl.style.color = '#fca5a5';
    }
    if (quickPillGroupBtn) quickPillGroupBtn.style.display = 'none';
    if (quickPillUndoBtn) quickPillUndoBtn.style.display = 'none';
    if (quickPillWaitBtn) quickPillWaitBtn.style.display = 'none';
    if (quickPillBldgBtn) quickPillBldgBtn.style.display = 'none';
    if (quickPillActionsBtn) quickPillActionsBtn.textContent = 'Info ▴';
    return;
  }

  // Enemy Threat Range Preview Quick Pill
  if (uiState.threatPreview) {
    const tp = uiState.threatPreview;
    if (tp.isTower) {
      const tower = getBuildingById(state, tp.entityId);
      if (!tower) return;
      const fObj = FACTIONS[tower.faction];
      if (quickPillThumbEl) {
        quickPillThumbEl.src = `./assets/sprites/building_${fObj.spritePrefix}_tower.png`;
        quickPillThumbEl.alt = 'Enemy Guard Tower';
      }
      if (quickPillTitleEl) {
        quickPillTitleEl.textContent = `Enemy Guard Tower · ${tower.hp} HP`;
      }
      if (quickPillSubEl) {
        quickPillSubEl.textContent = `⚠️ Strike Range ${tp.minRange}–${tp.maxRange} (Red)`;
        quickPillSubEl.style.color = '#fca5a5';
      }
    } else {
      const enemyUnit = getUnitById(state, tp.entityId);
      if (!enemyUnit) return;
      const uDef = UNIT_TYPES[enemyUnit.type];
      const fObj = FACTIONS[enemyUnit.faction];
      if (quickPillThumbEl) {
        quickPillThumbEl.src = getResolvedUnitSpriteSrc(fObj.id, enemyUnit.type, enemyUnit.team);
        quickPillThumbEl.alt = uDef.name;
      }
      if (quickPillTitleEl) {
        quickPillTitleEl.textContent = `Enemy ${uDef.name} · ${enemyUnit.hp} HP`;
      }
      if (quickPillSubEl) {
        if (enemyUnit.type === 'donkey') {
          quickPillSubEl.textContent = `💰 Carrying ${enemyUnit.routeReward || 0}🪙 · Auto-Caravan (No Attack)`;
        } else if (tp.isRanged && tp.minRange > 1) {
          quickPillSubEl.textContent = `⚠️ Fire ${tp.minRange}–${tp.maxRange} (Blind: 1) · Move ${tp.move}`;
        } else if (tp.maxRange > 0) {
          quickPillSubEl.textContent = `⚠️ Move ${tp.move} + Melee Strike Zone`;
        } else {
          quickPillSubEl.textContent = `⚠️ Transport Reach: Move ${tp.move}`;
        }
        quickPillSubEl.style.color = enemyUnit.type === 'donkey' ? '#fde047' : '#fca5a5';
      }
    }
    if (quickPillGroupBtn) quickPillGroupBtn.style.display = 'none';
    if (quickPillUndoBtn) quickPillUndoBtn.style.display = 'none';
    if (quickPillWaitBtn) quickPillWaitBtn.style.display = 'none';
    if (quickPillBldgBtn) quickPillBldgBtn.style.display = 'none';
    if (quickPillActionsBtn) quickPillActionsBtn.textContent = 'Stats ▴';
  }
}

function getResolvedUnitSpriteSrc(factionId, unitType, team = 1) {
  const tier = state ? getTeamMilitaryArmorTier(state, team) : 'base';
  const file = getUnitSpriteFilename(factionId, unitType, tier);
  return `./assets/sprites/${file}?v=${BUILD_ASSET_VERSION}`;
}

function getResolvedBuildingSpriteSrc(factionId, buildingType, variant = 1) {
  return `./assets/sprites/${getBuildingSpriteFilename(factionId, buildingType, variant)}?v=${BUILD_ASSET_VERSION}`;
}

function buildMarketSectionHtml(myTurn) {
  const rates = getMarketRates(state, 1);
  const r = state.players[1].resources;
  const isFree = Boolean(rates.sell_meat.isFreeTrade);
  const items = [
    { key: 'sell_meat', label: `${rates.sell_meat.giveAmt} 🥩`, out: '+1 🪙', ok: r.meat >= rates.sell_meat.giveAmt },
    { key: 'sell_wood', label: `${rates.sell_wood.giveAmt} 🪵`, out: '+1 🪙', ok: r.wood >= rates.sell_wood.giveAmt },
    { key: 'buy_meat',  label: `${rates.buy_meat.giveAmt} 🪙`,  out: '+1 🥩', ok: r.coin >= rates.buy_meat.giveAmt },
    { key: 'buy_wood',  label: `${rates.buy_wood.giveAmt} 🪙`,  out: '+1 🪵', ok: r.coin >= rates.buy_wood.giveAmt }
  ];

  return `
    <div class="popover-market-section">
      <div class="popover-section-label" style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
        <span>Market</span>
        ${isFree ? '<span style="color:#4ade80;font-size:0.66rem;font-weight:800;">✨ Free Trade 1:1 Ready</span>' : ''}
      </div>
      <div class="market-grid">
        ${items
          .map(
            it => `
            <button type="button" class="trade-btn" data-trade="${it.key}" ${!myTurn || !it.ok ? 'disabled' : ''}>
              <span>${it.label}</span>
              <span style="color:var(--accent-gold-bright);">→ ${it.out}</span>
            </button>`
          )
          .join('')}
      </div>
    </div>
  `;
}

function renderTilePopover(myTurn) {
  if (!tilePopoverEl || !popoverTabsEl || !popoverHeaderEl || !popoverScrollBodyEl) return;
  if (!uiState.popoverOpen) {
    tilePopoverEl.classList.remove('open');
    uiState.unitInfoOpen = false;
    uiState._lastPopoverKey = null;
    if (popoverFooterEl) {
      popoverFooterEl.innerHTML = '';
      popoverFooterEl.classList.remove('open');
    }
    if (unitInfoPopoverEl) unitInfoPopoverEl.classList.remove('open');
    return;
  }

  const wasOpen = tilePopoverEl.classList.contains('open');
  const prevScrollTop = popoverScrollBodyEl.scrollTop;
  const { x, y } = uiState.selectedTile;
  const { visibleUnits } = computeVisibility(state, 1);
  const unit = getUnitAt(state, x, y);
  const visUnit = unit && (unit.team === 1 || visibleUnits.has(unit.id)) ? unit : null;
  const bldg = getBuildingAt(state, x, y);
  const pop = getPopulationStatus(state, 1);
  const mustSac = myTurn && pop.mustSacrifice;

  // Toggle "⇄ Move / 🎯 Targets / ⚠️ Range" quick-collapse button whenever map highlights exist
  const activeSelUnit =
    myTurn && uiState.selectedUnitId ? getUnitById(state, uiState.selectedUnitId) : null;
  const canReturnToMapHighlights = Boolean(
    (activeSelUnit && !activeSelUnit.acted && (!activeSelUnit.moved || uiState.attackTargets.length > 0)) ||
      (myTurn && uiState.selectedTowerId && uiState.attackTargets.length > 0) ||
      uiState.threatPreview
  );
  if (collapsePopoverToMapBtn) {
    if (canReturnToMapHighlights) {
      collapsePopoverToMapBtn.style.display = 'inline-flex';
      collapsePopoverToMapBtn.textContent = uiState.threatPreview
        ? '⚠️ Range'
        : activeSelUnit && !activeSelUnit.moved
        ? '⇄ Move'
        : '🎯 Targets';
      tilePopoverEl.classList.add('has-map-btn');
    } else {
      collapsePopoverToMapBtn.style.display = 'none';
      tilePopoverEl.classList.remove('has-map-btn');
    }
  }

  // Case A: Empty tile — never open a wall popup (Wall Builder Mode now starts from an idle Villager's Action Card)
  if (!visUnit && !bldg) {
    popoverTabsEl.innerHTML = '';
    popoverTabsEl.classList.remove('has-tabs');
    if (popoverFooterEl) {
      popoverFooterEl.innerHTML = '';
      popoverFooterEl.classList.remove('open');
    }
    uiState.popoverOpen = false;
    uiState.unitInfoOpen = false;
    uiState._lastPopoverKey = null;
    tilePopoverEl.classList.remove('open');
    if (unitInfoPopoverEl) unitInfoPopoverEl.classList.remove('open');
    return;
  }

  // Case B: Shared Tile 2-Tab Switcher ([ Unit ] | [ Building ])
  if (visUnit && bldg) {
    const uName = UNIT_TYPES[visUnit.type].name;
    const bName = BUILDING_TYPES[bldg.type].name;
    if (uiState.popoverTab !== 'unit' && uiState.popoverTab !== 'building') {
      uiState.popoverTab = 'unit';
    }
    popoverTabsEl.classList.add('has-tabs');
    popoverTabsEl.innerHTML = `
      <button type="button" class="popover-tab-btn ${uiState.popoverTab === 'unit' ? 'active' : ''}" data-pop-tab="unit">
        Unit: ${escapeHtml(uName)}
      </button>
      <button type="button" class="popover-tab-btn ${uiState.popoverTab === 'building' ? 'active' : ''}" data-pop-tab="building">
        Building: ${escapeHtml(bName)}
      </button>
    `;
    popoverTabsEl.querySelectorAll('[data-pop-tab]').forEach(tabBtn => {
      tabBtn.addEventListener('click', e => {
        e.stopPropagation();
        uiState.popoverTab = tabBtn.dataset.popTab;
        uiState.unitInfoOpen = false;
        uiState.confirmingSacrificeUnitId = null;
        uiState.confirmingDemolishBuildingId = null;
        renderTilePopover(myTurn);
        syncTilePopoverPosition();
      });
    });
  } else {
    popoverTabsEl.innerHTML = '';
    popoverTabsEl.classList.remove('has-tabs');
    uiState.popoverTab = visUnit ? 'unit' : 'building';
  }

  const popKey = `${x},${y}:${uiState.popoverTab}:${visUnit?.id || ''}:${bldg?.id || ''}`;
  const shouldResetScrollTop = !wasOpen || uiState._lastPopoverKey !== popKey;
  uiState._lastPopoverKey = popKey;

  if (popoverFooterEl) {
    popoverFooterEl.innerHTML = '';
    popoverFooterEl.classList.remove('open');
  }

  // Render Active Tab ('unit' vs 'building')
  if (uiState.popoverTab === 'unit' && visUnit) {
    if (unitInfoToggleBtn) {
      unitInfoToggleBtn.style.display = 'inline-flex';
      tilePopoverEl.classList.add('has-info-btn');
    }

    const uDef = UNIT_TYPES[visUnit.type];
    const fObj = FACTIONS[visUnit.faction];
    const act = describeUnitActivity(state, visUnit);

    let statusTextHtml = '';
    if (visUnit.team === 1) {
      if (mustSac) {
        statusTextHtml = `<span style="color:#fca5a5;font-weight:700;">Sacrifice ${pop.deficit} Required</span>`;
      } else if (uDef.automated) {
        statusTextHtml = `<span style="color:#fde047;font-weight:700;">Automated Caravan</span>`;
      } else if (visUnit.acted) {
        statusTextHtml = `<span class="popover-status-spent">Exhausted</span>`;
      } else if (visUnit.moved) {
        statusTextHtml = `<span class="popover-status-ready">Moved · Can Act</span>`;
      } else {
        statusTextHtml = `<span class="popover-status-ready">Ready to Act</span>`;
      }
    } else {
      statusTextHtml = `<span style="color:#fca5a5;font-weight:700;">Enemy (${escapeHtml(fObj.name)})</span>`;
    }

    const actSummary = act ? `${escapeHtml(act.title)} · ` : '';
    const onHarvestSquare = Boolean(
      visUnit.type === 'villager' &&
        !bldg &&
        TERRAIN_TYPES[state.grid[visUnit.y]?.[visUnit.x]]?.resource
    );
    const actDetailColor =
      visUnit.type === 'donkey'
        ? '#fde68a'
        : act?.mapBadge
        ? '#86efac'
        : '#cbd5e1';
    const actDetailHtml =
      act && ((visUnit.type === 'villager' && (act.mapBadge || onHarvestSquare)) || visUnit.type === 'donkey')
        ? `<div style="font-size:0.71rem;color:${actDetailColor};margin-top:2px;font-weight:700;">${act.icon} ${escapeHtml(act.detail)}</div>`
        : '';

    const matchupInfo = COMBAT_MATCHUPS[visUnit.type];
    const strongAgainstHtml =
      matchupInfo && matchupInfo.strongAgainst
        ? `<div><span class="counter-pill">⚔️ Strong vs: ${escapeHtml(matchupInfo.strongAgainst)}</span></div>`
        : '';

    const uEff = getEffectiveUnitStats(state, visUnit.team, visUnit.type) || uDef;
    const uMaxHp = visUnit.maxHp || uEff.hp || uDef.hp;
    const dimThumb = visUnit.team === 1 && visUnit.acted && !uDef.automated;

    // DEC-044: Lead with unit identity & actions — stats & Sacrifice live inside the floating ⓘ Info pop-up
    popoverHeaderEl.innerHTML = `
      <div class="popover-entity-row">
        <img class="entity-thumb" src="${getResolvedUnitSpriteSrc(fObj.id, visUnit.type, visUnit.team)}" alt="${escapeHtml(uDef.name)}" style="${dimThumb ? 'filter:grayscale(1) brightness(0.65);' : ''}" />
        <div>
          <div class="popover-entity-title">${escapeHtml(uDef.name)} · ${visUnit.hp}/${uMaxHp} HP</div>
          <div class="popover-entity-sub">${actSummary}${statusTextHtml}</div>
          ${actDetailHtml}
        </div>
      </div>
    `;

    // Populate floating ⓘ Unit Info Pop-up (Stats, Matchups & Sacrifice)
    if (unitInfoTitleEl && unitInfoBodyEl) {
      unitInfoTitleEl.textContent = `${uDef.name} · ${visUnit.hp}/${uMaxHp} HP`;
      const dmgScaleNote =
        uEff.power > 0 && visUnit.hp < 10
          ? `<div style="font-size:0.71rem;color:#fcd34d;font-weight:700;">⚠️ Damaged: deals ${Math.round(visUnit.hp * 10)}% combat power (${visUnit.hp}/10 HP)</div>`
          : '';
      let sacrificeHtml = '';
      if (myTurn && visUnit.team === 1) {
        const cargoCount = Array.isArray(visUnit.cargo) ? visUnit.cargo.length : 0;
        const cargoSuffix = cargoCount > 0 ? ` (+${cargoCount} Aboard)` : '';
        if (uiState.confirmingSacrificeUnitId === visUnit.id) {
          sacrificeHtml = `
            <div class="unit-info-divider"></div>
            <div class="sacrifice-inline-row" style="margin-top:0;">
              <button id="confirmSacrificeUnitBtn" type="button" class="btn btn-danger-solid" style="flex:1;">
                🔥 Confirm Sacrifice${cargoSuffix}?
              </button>
              <button id="cancelSacrificeUnitBtn" type="button" class="btn">
                Cancel
              </button>
            </div>`;
        } else {
          sacrificeHtml = `
            <div class="unit-info-divider"></div>
            <button id="armSacrificeUnitBtn" type="button" class="btn btn-danger" style="width:100%;">
              Sacrifice ${escapeHtml(uDef.name)}${cargoSuffix}
            </button>`;
        }
      }

      unitInfoBodyEl.innerHTML = `
        <div class="stat-pills" style="margin-top:0;">
          <span class="stat-pill">Power: ${uEff.power}</span>
          <span class="stat-pill">Armor: ${uEff.armor}</span>
          <span class="stat-pill">Move: ${uEff.move}</span>
          <span class="stat-pill">Range: ${uEff.maxRange > 0 ? (uEff.minRange === uEff.maxRange ? uEff.maxRange : `${uEff.minRange}–${uEff.maxRange}`) : '—'}</span>
          <span class="stat-pill">Sight: ${uEff.vision}</span>
        </div>
        ${dmgScaleNote}
        ${strongAgainstHtml}
        ${sacrificeHtml}
      `;
    }

    const formatRepairCost = rCost => {
      const parts = [];
      if (rCost.wood > 0) parts.push(`${rCost.wood}🪵`);
      if (rCost.coin > 0) parts.push(`${rCost.coin}🪙`);
      return parts.length > 0 ? parts.join(' ') : 'Free';
    };

    const actionBlocks = [];
    if (myTurn && !mustSac && visUnit.team === 1 && !visUnit.acted && !uDef.automated) {
      // Direct Attack options right at the top of the Action Card whenever enemy targets are in range
      if (uiState.attackTargets && uiState.attackTargets.length > 0) {
        const atkBtns = [];
        for (const tgt of uiState.attackTargets) {
          const fc = previewCombat(state, visUnit.id, tgt.x, tgt.y, false);
          if (!fc) continue;
          const defUnit = !fc.isBuilding ? getUnitById(state, fc.defenderId) : null;
          const defBldg = fc.isBuilding ? getBuildingById(state, fc.defenderId) : null;
          const defFac = FACTIONS[fc.defenderFaction];
          const defName = fc.isBuilding
            ? BUILDING_TYPES[fc.defenderType]?.name || 'Structure'
            : UNIT_TYPES[fc.defenderType]?.name || 'Unit';
          const defHp = defUnit
            ? `${defUnit.hp}/${defUnit.maxHp || UNIT_TYPES[defUnit.type]?.hp || 10}`
            : defBldg
            ? `${defBldg.hp}/${defBldg.maxHp || BUILDING_TYPES[defBldg.type]?.hp || 10}`
            : `${fc.defenderStartHp}`;
          const defSpriteSrc = fc.isBuilding
            ? fc.defenderType === 'wall'
              ? `./assets/sprites/building_wall_straight.png?v=${BUILD_ASSET_VERSION}`
              : fc.defenderType === 'gate'
              ? `./assets/sprites/building_wall_gate_closed.png?v=${BUILD_ASSET_VERSION}`
              : getResolvedBuildingSpriteSrc(defFac.id, fc.defenderType, defBldg?.variant === 2 ? 2 : 1)
            : getResolvedUnitSpriteSrc(defFac.id, fc.defenderType, fc.defenderTeam);
          const dmgTag = fc.defenderDestroyed
            ? `-${fc.damage} HP · KO!`
            : fc.counterDamage > 0
            ? `-${fc.damage} / Cntr -${fc.counterDamage}`
            : `-${fc.damage} HP`;
          atkBtns.push(`
            <button type="button" class="action-item-btn" data-card-attack="${tgt.x},${tgt.y}" style="border-color:rgba(248,113,113,0.55);background:rgba(127,29,29,0.34);">
              <span class="action-item-left">
                <img src="${defSpriteSrc}" alt="${escapeHtml(defName)}" />
                <span>
                  <strong style="display:block;font-size:0.8rem;color:#fecaca;">⚔️ Attack ${escapeHtml(defName)}</strong>
                  <span style="font-size:0.7rem;color:#fca5a5;">Enemy (${defHp} HP)</span>
                </span>
              </span>
              <span class="cost-tag" style="color:#fef08a;border-color:rgba(248,113,113,0.52);background:rgba(153,27,27,0.68);">${dmgTag}</span>
            </button>`);
        }
        if (atkBtns.length > 0) {
          actionBlocks.push(atkBtns.join(''));
        }
      }

      // 1-Turn Civilian Repair option when standing on a damaged owned building
      const repairInfo = getRepairableBuildingForVillager(state, visUnit.id);
      if (repairInfo) {
        const rb = repairInfo.building;
        const rbDef = BUILDING_TYPES[rb.type];
        const discount = state.players[1].costDiscountActive;
        const rbHouseVar = rb.variant === 2 ? 2 : 1;
        const rbSprite =
          rb.type === 'house'
            ? `building_${fObj.spritePrefix}_house_${rbHouseVar}.png`
            : `building_${fObj.spritePrefix}_${rb.type}.png`;
        actionBlocks.push(`
          <button id="repairBldgBtn" type="button" class="action-item-btn" ${!repairInfo.affordable ? 'disabled' : ''}>
            <span class="action-item-left">
              <img src="./assets/sprites/${rbSprite}" alt="${escapeHtml(rbDef.name)}" />
              <span>
                <strong style="display:block;font-size:0.8rem;">🔧 Repair ${escapeHtml(rbDef.name)} (${rb.hp} → ${repairInfo.maxHp} HP)</strong>
                <span style="font-size:0.7rem;color:var(--text-muted);">1-turn repair · Frees Villager</span>
              </span>
            </span>
            <span class="cost-tag ${discount ? 'discounted' : ''}">${formatRepairCost(repairInfo.cost)}</span>
          </button>`);
      }

      // Explicit Civilian Gathering Action (Chop Wood / Hunt / Harvest / Mine Gold — DEC-033)
      const harvestOpt = getVillagerHarvestOption(state, visUnit.id);
      if (harvestOpt) {
        const stockText =
          harvestOpt.remainingCharges !== null
            ? ` · ${harvestOpt.remainingCharges}/${MAX_RESOURCE_CHARGES} left`
            : '';
        const harvestSub = harvestOpt.alreadyActive
          ? `Active (+1 ${harvestOpt.resourceLabel}/turn${stockText}) · Click Wait to stop`
          : `+1 ${harvestOpt.resourceLabel}/turn${stockText} · Auto-repeats`;
        const harvestBadge = harvestOpt.alreadyActive ? 'Active' : '+1/d';
        actionBlocks.push(`
          <button id="startHarvestBtn" type="button" class="action-item-btn" style="border-color:rgba(74,222,128,0.48);background:rgba(20,83,45,0.34);">
            <span class="action-item-left">
              <img src="./assets/sprites/${harvestOpt.sprite}" alt="${escapeHtml(harvestOpt.resourceLabel)}" />
              <span>
                <strong style="display:block;font-size:0.8rem;color:#dcfce7;">${harvestOpt.icon} ${escapeHtml(harvestOpt.actionLabel)}</strong>
                <span style="font-size:0.7rem;color:#bbf7d0;">${escapeHtml(harvestSub)}</span>
              </span>
            </span>
            <span class="cost-tag" style="color:#86efac;border-color:rgba(74,222,128,0.45);background:rgba(20,83,45,0.65);">${harvestBadge}</span>
          </button>`);
      }

      // Villager construction options
      const buildOptions = getBuildableByVillager(state, visUnit.id);
      if (buildOptions.length > 0) {
        const discount = state.players[1].costDiscountActive || hasTech(state, 1, 'eco_5');
        const nextHouseVar = ((state.players[1].houseVariantSeq || 0) % 2) + 1;
        actionBlocks.push(
          buildOptions
            .map(bKey => {
              const bDef = BUILDING_TYPES[bKey];
              const cost = getEffectiveBuildingCost(state, 1, bKey);
              const popCost = bDef.popCost || 0;
              const popOk = !(popCost > 0 && pop.current + popCost > pop.cap);
              const ok = canAfford(state, 1, cost) && popOk;
              const bSpriteSrc = getResolvedBuildingSpriteSrc(fObj.id, bKey, nextHouseVar);
              const subText =
                bKey === 'house'
                  ? '+5 Pop Cap · 1-turn build · Plains only'
                  : bKey === 'town'
                  ? '+3 Pop Cap · 1-turn build · Frees Villager'
                  : bKey === 'grand_academy'
                  ? 'Unique landmark · Awards Scrolls · Cannot rebuild if lost!'
                  : bKey === 'sheep_pasture'
                  ? 'Destructible · +2 Meat/d unharvested (max 10)'
                  : popCost > 0
                  ? !popOk
                    ? `Uses ${popCost} Pop · Pop Full (${pop.current}/${pop.cap})`
                    : `Uses ${popCost} Pop · 1-turn build · Frees Villager`
                  : '1-turn build · Frees Villager';
              return `
                <button type="button" class="action-item-btn" data-vbuild="${bKey}" ${!ok ? 'disabled' : ''}>
                  <span class="action-item-left">
                    <img src="${bSpriteSrc}" alt="${escapeHtml(bDef.name)}" />
                    <span>
                      <strong style="display:block;font-size:0.8rem;">Build ${escapeHtml(bDef.name)}</strong>
                      <span style="font-size:0.7rem;color:var(--text-muted);">${subText}</span>
                    </span>
                  </span>
                  <span class="cost-tag ${discount ? 'discounted' : ''}">${cost.wood}🪵 ${cost.coin}🪙</span>
                </button>`;
            })
            .join('')
        );
      }

      // DEC-043: Root-anchored Villager Wall Builder Mode (starts on Villager square, 3 tiles/day, auto step-back)
      if (visUnit.type === 'villager' && !visUnit.acted && !visUnit.buildingTargetId) {
        const wallInfo = canVillagerStartWallBuilder(state, visUnit.id);
        const discount = state.players[1].costDiscountActive || hasTech(state, 1, 'eco_5');
        const wallSub = !wallInfo.canBuildHere
          ? 'Cannot build wall on this terrain'
          : !wallInfo.hasStepBack
          ? 'No open adjacent square to step back'
          : wallInfo.maxAffordable < 1
          ? 'Insufficient Wood or Coin'
          : `Starts here · 3 tiles/day (up to ${wallInfo.maxAffordable})`;
        actionBlocks.push(`
          <button id="enterVillagerWallBtn" type="button" class="action-item-btn" ${!wallInfo.ok ? 'disabled' : ''}>
            <span class="action-item-left">
              <img src="./assets/sprites/building_wall_straight.png?v=${BUILD_ASSET_VERSION}" alt="Build Wall" />
              <span>
                <strong style="display:block;font-size:0.8rem;">Build Wall</strong>
                <span style="font-size:0.7rem;color:var(--text-muted);">${wallSub}</span>
              </span>
            </span>
            <span class="cost-tag ${discount ? 'discounted' : ''}">${wallInfo.unitCost.wood}🪵 ${wallInfo.unitCost.coin}🪙 /tile</span>
          </button>`);
      }

      const isQueuedUnit = Boolean(
        visUnit.moved &&
          !visUnit.acted &&
          uiState.regimentQueue.length > 0 &&
          uiState.regimentQueue[0] === visUnit.id
      );

      if (isQueuedUnit) {
        const qTotal = Math.max(uiState.regimentQueueTotal || 1, uiState.regimentQueue.length);
        const qStep = qTotal - uiState.regimentQueue.length + 1;
        actionBlocks.unshift(`
          <div class="pop-cap-notice-card" style="border-color:rgba(250,204,21,0.55);color:#fef08a;padding:6px 9px;font-size:0.74rem;display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span>⚔️ Regiment ${qStep} of ${qTotal} · Choose Action</span>
            ${
              uiState.regimentQueue.length > 1
                ? `<button id="waitAllRegimentBtn" type="button" class="btn btn-slate" style="padding:3px 8px;font-size:0.7rem;">Wait All (${uiState.regimentQueue.length})</button>`
                : ''
            }
          </div>`);
      }

      // DEC-044: Pinned Bottom Action Footer — Undo + Wait always visible below scrollable actions
      if (popoverFooterEl) {
        let undoBtnHtml;
        if (isQueuedUnit && uiState.undoableRegimentMarch) {
          if (!uiState.undoableRegimentMarch.revealedNewEnemy) {
            undoBtnHtml = `<button id="undoRegimentMarchBtn" type="button" class="btn btn-slate" style="border-color:rgba(125,211,252,0.55);color:#bae6fd;" title="Undo regiment march">↩️ Undo</button>`;
          } else {
            undoBtnHtml = `<button id="undoRegimentMarchBtn" type="button" class="btn btn-slate" disabled title="Undo locked — spotted enemy">↩️ Undo</button>`;
          }
        } else if (
          visUnit.moved &&
          !visUnit.acted &&
          uiState.undoableMove &&
          uiState.undoableMove.unitId === visUnit.id
        ) {
          if (!uiState.undoableMove.revealedNewEnemy) {
            undoBtnHtml = `<button id="undoMoveBtn" type="button" class="btn btn-slate" style="border-color:rgba(125,211,252,0.55);color:#bae6fd;" title="Undo move">↩️ Undo</button>`;
          } else {
            undoBtnHtml = `<button id="undoMoveBtn" type="button" class="btn btn-slate" disabled title="Undo locked — spotted enemy">↩️ Undo</button>`;
          }
        } else {
          undoBtnHtml = `<button id="undoMoveBtn" type="button" class="btn btn-slate" disabled title="Move unit first to undo">↩️ Undo</button>`;
        }

        popoverFooterEl.innerHTML = `
          ${undoBtnHtml}
          <button id="waitUnitBtn" type="button" class="btn btn-slate">Wait</button>
        `;
        popoverFooterEl.classList.add('open');
      }
    }

    // Transport passenger unload options (available anytime on your turn for any transport carrying cargo — DEC-045)
    if (
      myTurn &&
      !mustSac &&
      visUnit.team === 1 &&
      (uDef.capacity || 0) > 0 &&
      Array.isArray(visUnit.cargo) &&
      visUnit.cargo.length > 0
    ) {
      const drops = getWagonDropTiles(state, visUnit.id);
      actionBlocks.push(
        visUnit.cargo
          .map(
            (p, idx) => `
            <button type="button" class="action-item-btn" data-unload="${idx}" ${drops.length === 0 ? 'disabled' : ''}>
              <span class="action-item-left">
                <img src="${getResolvedUnitSpriteSrc(fObj.id, p.type, 1)}" alt="${p.type}" />
                <span><strong>Unload ${escapeHtml(UNIT_TYPES[p.type].name)}</strong> (${p.hp}/10 HP)</span>
              </span>
              <span class="cost-tag">Select Tile</span>
            </button>`
          )
          .join('')
      );
    }

    popoverScrollBodyEl.innerHTML =
      actionBlocks.length > 0 ? `<div class="action-list">${actionBlocks.join('')}</div>` : '';
  } else if (bldg) {
    if (unitInfoToggleBtn) {
      unitInfoToggleBtn.style.display = 'none';
      tilePopoverEl.classList.remove('has-info-btn');
    }
    uiState.unitInfoOpen = false;
    if (unitInfoPopoverEl) unitInfoPopoverEl.classList.remove('open');

    const formatRepairCost = rCost => {
      const parts = [];
      if (rCost.wood > 0) parts.push(`${rCost.wood}🪵`);
      if (rCost.coin > 0) parts.push(`${rCost.coin}🪙`);
      return parts.length > 0 ? parts.join(' ') : 'Free';
    };

    const bDef = BUILDING_TYPES[bldg.type];
    const bEff = getEffectiveBuildingStats(state, bldg.team, bldg.type) || bDef;
    const bMaxHp = bldg.maxHp || bEff.hp || bDef.hp;
    const fObj = FACTIONS[bldg.faction];
    const isOccupiedGate = bldg.type === 'gate' && Boolean(unit);
    const houseVar = bldg.variant === 2 ? 2 : 1;
    const bSpriteSrc =
      bldg.type === 'wall'
        ? `./assets/sprites/building_wall_straight.png?v=${BUILD_ASSET_VERSION}`
        : bldg.type === 'gate'
        ? isOccupiedGate
          ? `./assets/sprites/building_wall_gate_open.png?v=${BUILD_ASSET_VERSION}`
          : `./assets/sprites/building_wall_gate_closed.png?v=${BUILD_ASSET_VERSION}`
        : bldg.underConstruction
        ? './assets/sprites/building_under_construction.png'
        : getResolvedBuildingSpriteSrc(fObj.id, bldg.type, houseVar);

    const ownerNote = bldg.team === 1 ? 'Your Structure' : `Enemy (${fObj.name})`;
    const donkeySpawnNote =
      bldg.type === 'hq' && bldg.spawningDonkey ? ` · 🫏 Donkey in ${bldg.donkeyTurnsLeft || 1}d` : '';
    const buildStateNote =
      (bldg.underConstruction
        ? ' · Completes Next Turn'
        : bldg.underRepair
        ? ' · 🔧 Repairing (Full HP Next Turn)'
        : '') + donkeySpawnNote;
    const popPill = bDef.popBonus
      ? `<span class="stat-pill" style="color:#fde68a;border-color:rgba(245,158,11,0.45);">${
          bldg.underConstruction ? `+${bDef.popBonus} Pop When Built` : `+${bDef.popBonus} Pop Cap`
        }</span>`
      : '';
    const popCostPill =
      (bDef.popCost || 0) > 0
        ? `<span class="stat-pill" style="color:#93c5fd;border-color:rgba(96,165,250,0.45);">Uses ${bDef.popCost} Pop</span>`
        : '';
    const gatePill =
      bldg.type === 'gate'
        ? `<span class="stat-pill">${isOccupiedGate ? '🚪 Gate Open' : '🔒 Gate Closed'} (${
            getGateOrientation(state, bldg) === 'vertical' ? 'Vertical' : 'Horizontal'
          })</span>`
        : '';
    const pasturePill =
      bldg.type === 'sheep_pasture' && !bldg.underConstruction
        ? `<span class="stat-pill" style="color:#86efac;border-color:rgba(74,222,128,0.45);">🐑 ${bldg.meatCharges || 0}/${bDef.maxMeat || 10} Meat (+2/d unworked)</span>`
        : '';
    const towerRangePill =
      bldg.type === 'tower' && !bldg.underConstruction
        ? `<span class="stat-pill" style="color:#bae6fd;border-color:rgba(56,189,248,0.45);">Range ${bEff.minRange}–${bEff.maxRange} · Pwr ${bEff.power}</span>
           <span class="stat-pill" style="color:#fde68a;border-color:rgba(245,158,11,0.45);">Auto-Fires at Turn Start (Siege → Strongest)</span>`
        : '';

    popoverHeaderEl.innerHTML = `
      <div class="popover-entity-row">
        <img class="entity-thumb" src="${bSpriteSrc}" alt="${escapeHtml(bDef.name)}" />
        <div>
          <div class="popover-entity-title">${escapeHtml(bDef.name)} · ${bldg.hp}/${bMaxHp} HP</div>
          <div class="popover-entity-sub">${escapeHtml(ownerNote)}${buildStateNote}</div>
        </div>
      </div>
      <div class="stat-pills">
        <span class="stat-pill">Armor: ${bEff.armor}</span>
        <span class="stat-pill">Cover: ${'★'.repeat(bEff.stars) || '0★'}</span>
        ${popPill}
        ${popCostPill}
        ${gatePill}
        ${pasturePill}
        ${towerRangePill}
      </div>
    `;

    const bBlocks = [];
    if (bldg.team === 1 && bldg.type === 'grand_academy') {
      const acSt = getGrandAcademyStatus(state, 1);
      const acSub = bldg.underConstruction
        ? 'Completes next turn (+1 Scroll on completion)'
        : acSt.active
        ? `Researching ${RESEARCH_TREE[acSt.active.id]?.name || ''} (${acSt.active.daysLeft}d left) · ${acSt.scrolls} Scrolls`
        : `${acSt.scrolls} Scroll${acSt.scrolls === 1 ? '' : 's'} ready · Next Scroll in ${acSt.daysUntilScroll}d`;
      bBlocks.push(`
        <button id="openAcademyFromPopoverBtn" type="button" class="btn btn-gold" style="width:100%;padding:9px 12px;">
          🏛️ Open Research Skill Tree (${acSt.scrolls} 📜)
        </button>
        <div class="pop-cap-notice-card" style="border-color:rgba(229,179,75,0.42);color:#fde68a;">
          ${escapeHtml(acSub)} · Defend carefully — cannot be rebuilt if destroyed!
        </div>`);
    }

    if (myTurn && !mustSac && bldg.team === 1) {
      // 0. Damaged Building Repair Option / Cost Preview (excludes impassable & unrepairable Walls/Gates)
      if (!bldg.underConstruction && !bldg.underRepair && !bDef.impassable && !bDef.unrepairable && bldg.hp < bMaxHp) {
        const villagerRepair =
          unit && unit.team === 1 && unit.type === 'villager' && !unit.acted
            ? getRepairableBuildingForVillager(state, unit.id)
            : null;
        if (villagerRepair) {
          const discount = state.players[1].costDiscountActive || hasTech(state, 1, 'sci_2');
          bBlocks.push(`
            <button id="repairBldgBtn" type="button" class="action-item-btn" ${!villagerRepair.affordable ? 'disabled' : ''}>
              <span class="action-item-left">
                <img src="${bSpriteSrc}" alt="${escapeHtml(bDef.name)}" />
                <span>
                  <strong style="display:block;font-size:0.8rem;">🔧 Repair ${escapeHtml(bDef.name)} (${bldg.hp} → ${bMaxHp} HP)</strong>
                  <span style="font-size:0.7rem;color:var(--text-muted);">1-turn repair · Uses Villager on tile</span>
                </span>
              </span>
              <span class="cost-tag ${discount ? 'discounted' : ''}">${formatRepairCost(villagerRepair.cost)}</span>
            </button>`);
        } else {
          const estCost = getBuildingRepairCost(state, 1, bldg);
          if (estCost) {
            bBlocks.push(`
              <div class="pop-cap-notice-card" style="border-color:rgba(56,189,248,0.42);color:#bae6fd;">
                🔧 Damaged (${bldg.hp}/${bMaxHp} HP) — Move a Villager onto this structure to repair in 1 turn (${formatRepairCost(estCost)}).
              </div>`);
          }
        }
      }

      // 1. Unit Training Options (includes research-locked previews)
      if (!bldg.underConstruction && !bldg.acted && bDef.spawns.length > 0 && !unit) {
        const discount = state.players[1].costDiscountActive || hasTech(state, 1, 'mil_3') || hasTech(state, 1, 'mil_7');
        if (pop.atCap) {
          bBlocks.push(`
            <div class="pop-cap-notice-card">
              Population Full (${pop.current}/${pop.cap}) — Build a House (+5) or Town (+3), or Sacrifice a unit.
            </div>`);
        }
        bBlocks.push(
          bDef.spawns
            .map(uKey => {
              const uDef = UNIT_TYPES[uKey];
              const uEff = getEffectiveUnitStats(state, 1, uKey) || uDef;
              const unlocked = isUnitUnlockedForTeam(state, 1, uKey);
              const cost = getEffectiveUnitCost(state, 1, uKey);
              const ok = unlocked && canAfford(state, 1, cost) && !pop.atCap;
              const reqNode = uDef.requiresTech ? RESEARCH_TREE[uDef.requiresTech] : null;
              const subLine = unlocked
                ? `Pwr ${uEff.power} · Arm ${uEff.armor} · Mv ${uEff.move}${uDef.ranged ? ` · Rng ${uEff.minRange}–${uEff.maxRange}` : ''}`
                : `🔒 Requires ${reqNode ? reqNode.name : 'Grand Academy'} research`;
              return `
                <button type="button" class="action-item-btn" data-spawn="${uKey}" ${!ok ? 'disabled' : ''}>
                  <span class="action-item-left">
                    <img src="${getResolvedUnitSpriteSrc(fObj.id, uKey, 1)}" alt="${escapeHtml(uDef.name)}" style="${unlocked ? '' : 'filter:grayscale(1) opacity(0.6);'}" />
                    <span>
                      <strong style="display:block;font-size:0.8rem;">${unlocked ? `Train ${escapeHtml(uDef.name)}` : `🔒 ${escapeHtml(uDef.name)}`}</strong>
                      <span style="font-size:0.7rem;color:var(--text-muted);">${escapeHtml(subLine)}</span>
                    </span>
                  </span>
                  <span class="cost-tag ${discount && unlocked ? 'discounted' : ''}">${cost.meat}🥩 ${cost.coin}🪙</span>
                </button>`;
            })
            .join('')
        );
      }

      // 1b. Kingdom Trade Donkey Caravan at Headquarters (max 1 per player, 2-day spawn or 1-day with Armored Caravans)
      if (!bldg.underConstruction && bldg.type === 'hq') {
        const dk = getDonkeySpawnStatus(state, 1);
        const discount = state.players[1].costDiscountActive;
        const dkMaxHp = getEffectiveUnitStats(state, 1, 'donkey')?.hp || UNIT_TYPES.donkey.hp;
        if (dk.activeDonkey) {
          bBlocks.push(`
            <div class="pop-cap-notice-card" style="border-color:rgba(250,204,21,0.45);color:#fef08a;">
              🫏 Trade Donkey Active (${dk.activeDonkey.hp}/${dkMaxHp} HP) — Carrying +${dk.activeDonkey.routeReward || 2}🪙 on route (Max 1 · Uses 1 Pop).
            </div>`);
        } else if (dk.spawning) {
          bBlocks.push(`
            <div class="pop-cap-notice-card" style="border-color:rgba(250,204,21,0.45);color:#fef08a;">
              🫏 Spawning Trade Donkey — Arrives in ${dk.turnsLeft} day${dk.turnsLeft === 1 ? '' : 's'} (Uses 1 Pop).
            </div>`);
        } else {
          const dkSub = !dk.meetsTownReq
            ? `Hold ${dk.requiredTowns} Towns to unlock (${dk.ownedTowns}/${dk.requiredTowns} held)`
            : dk.hqBusy
            ? `HQ already acted this turn · ${dk.spawnTurns}-day spawn · 1 Pop`
            : dk.atPopCap
            ? `Pop Full (${pop.current}/${pop.cap}) · ${dk.spawnTurns}-day spawn · 1 Pop`
            : `${dk.spawnTurns}-day spawn · 1 Pop · Auto-trades (${dk.ownedTowns}/${dk.requiredTowns} Towns)`;
          bBlocks.push(`
            <button id="spawnDonkeyBtn" type="button" class="action-item-btn" ${!dk.canSpawn ? 'disabled' : ''}>
              <span class="action-item-left">
                <img src="./assets/sprites/npc_trading_donkey.png?v=${BUILD_ASSET_VERSION}" alt="Trade Donkey" />
                <span>
                  <strong style="display:block;font-size:0.8rem;">Spawn Trade Donkey (Max 1)</strong>
                  <span style="font-size:0.7rem;color:var(--text-muted);">${escapeHtml(dkSub)}</span>
                </span>
              </span>
              <span class="cost-tag ${discount ? 'discounted' : ''}">${dk.cost.meat}🥩 ${dk.cost.coin}🪙</span>
            </button>`);
        }
      }

      // 2. Market (available on completed owned HQ & Towns anytime during your turn!)
      if (!bldg.underConstruction && (bldg.type === 'hq' || bldg.type === 'town')) {
        bBlocks.push(buildMarketSectionHtml(myTurn));
      }

      // 3. Wall -> Gate & Orientation Controls
      if (bldg.type === 'wall') {
        const gateInfo = getGateConversionInfo(state, bldg.x, bldg.y, 1);
        if (gateInfo.canConvert) {
          const orientLabel = gateInfo.orientation === 'vertical' ? 'Vertical' : 'Horizontal';
          bBlocks.push(`
            <button id="convertToGateBtn" type="button" class="btn btn-gold" style="width:100%;">
              🚪 Convert to Wall Gate (${orientLabel})
            </button>`);
        } else {
          bBlocks.push(`
            <button id="convertToGateBtn" type="button" class="btn" disabled style="width:100%;">
              🚪 Convert to Wall Gate (Straight Only)
            </button>`);
        }

        const curShape = WALL_SHAPES[bldg.shapeIndex || 0].label;
        bBlocks.push(`
          <button id="flipWallBtn" type="button" class="btn btn-slate" style="width:100%;">
            Flip Wall Shape (${escapeHtml(curShape)})
          </button>`);
      }

      // 4. Gate Controls
      if (bldg.type === 'gate') {
        const connMask = getWallConnectionMask(state, bldg.x, bldg.y, 1);
        if (connMask === 0) {
          const curOrient = getGateOrientation(state, bldg) === 'vertical' ? 'Vertical' : 'Horizontal';
          bBlocks.push(`
            <button id="flipGateBtn" type="button" class="btn btn-slate" style="width:100%;">
              Flip Gate Axis (${curOrient})
            </button>`);
        }
        bBlocks.push(`
          <button id="convertToWallBtn" type="button" class="btn btn-slate" style="width:100%;" ${unit ? 'disabled' : ''}>
            ${unit ? 'Move Unit Out to Seal Gate' : '🧱 Seal Back to Stone Wall'}
          </button>`);
      }
    }

    // 5. Self-Demolition (2-tap blocking confirmation matching Sacrifice; also available on pop-consuming structures like Guard Towers during mandatory sacrifice!)
    if (myTurn && bldg.team === 1 && bDef.demolishable && (!mustSac || (bDef.popCost || 0) > 0)) {
      const popReliefNote = (bDef.popCost || 0) > 0 ? ` (-${bDef.popCost} Pop)` : '';
      if (uiState.confirmingDemolishBuildingId === bldg.id) {
        bBlocks.push(`
          <div class="sacrifice-inline-row" style="margin-top:0;">
            <button id="confirmDemolishBldgBtn" type="button" class="btn btn-danger-solid" style="flex:1;">
              🔥 Confirm Demolish${popReliefNote}?
            </button>
            <button id="cancelDemolishBldgBtn" type="button" class="btn">
              Cancel
            </button>
          </div>`);
      } else {
        bBlocks.push(`
          <button id="armDemolishBldgBtn" type="button" class="btn btn-danger" style="width:100%;">
            Demolish ${bldg.underConstruction ? 'Construction Site' : escapeHtml(bDef.name)}${popReliefNote}
          </button>`);
      }
    }

    popoverScrollBodyEl.innerHTML =
      bBlocks.length > 0 ? `<div class="action-list">${bBlocks.join('')}</div>` : '';
  }

  popoverScrollBodyEl.scrollTop = shouldResetScrollTop ? 0 : prevScrollTop;

  // Bind Popover Action Listeners
  popoverScrollBodyEl.querySelectorAll('[data-card-attack]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!visUnit || visUnit.team !== 1 || visUnit.acted) return;
      const [tx, ty] = btn.dataset.cardAttack.split(',').map(Number);
      await executeConfirmedAttack(visUnit.id, tx, ty, false);
    });
  });

  document.getElementById('openAcademyFromPopoverBtn')?.addEventListener('click', () => {
    uiState.popoverOpen = false;
    openAcademyModal();
  });

  document.getElementById('repairBldgBtn')?.addEventListener('click', () => {
    const repairer = unit && unit.team === 1 && unit.type === 'villager' ? unit : null;
    if (!repairer) return;
    const res = startVillagerRepair(state, repairer.id);
    if (res.ok) {
      unitAudio.playUnitVocal(state, repairer, 'move');
      vfx.spawnBurst(x, y, 'sparks');
      vfx.addFloatingText(x, y, '🔧 Repairing', '#38bdf8', 0.95);
      addLog(
        `Villager started repairing ${BUILDING_TYPES[res.building.type].name} (restores ${res.maxHp} HP next turn).`
      );
      if (uiState.regimentQueue.length > 0) {
        advanceRegimentQueue();
        return;
      }
      selectTile(x, y, { activateEntity: false, openPopover: false });
    }
  });

  document.getElementById('startHarvestBtn')?.addEventListener('click', () => {
    if (!visUnit || visUnit.team !== 1 || visUnit.type !== 'villager') return;
    const res = startVillagerHarvest(state, visUnit.id);
    if (res.ok) {
      unitAudio.playUnitVocal(state, visUnit, 'move');
      vfx.spawnBurst(x, y, 'dust');
      vfx.addFloatingText(x, y, `${res.option.icon} ${res.option.actionLabel}`, '#86efac', 0.95);
      addLog(
        `Villager started ${res.option.actionLabel} at [${x}, ${y}] (+1 ${res.option.resourceLabel}/turn until moved or stopped).`
      );
      if (uiState.regimentQueue.length > 0) {
        advanceRegimentQueue();
        return;
      }
      selectTile(x, y, { activateEntity: false, openPopover: false });
    } else if (res.reason) {
      addLog(res.reason);
    }
  });

  popoverScrollBodyEl.querySelectorAll('[data-vbuild]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!visUnit) return;
      const res = startVillagerBuild(state, visUnit.id, btn.dataset.vbuild);
      if (res.ok) {
        unitAudio.playUnitVocal(state, visUnit, 'move');
        vfx.spawnBurst(x, y, 'dust');
        addLog(`Villager started constructing ${BUILDING_TYPES[btn.dataset.vbuild].name} (completes next turn).`);
        if (uiState.regimentQueue.length > 0) {
          advanceRegimentQueue();
          return;
        }
        selectTile(x, y, { activateEntity: false, openPopover: false });
      }
    });
  });

  document.getElementById('enterVillagerWallBtn')?.addEventListener('click', () => {
    if (!visUnit) return;
    enterVillagerWallBuilderMode(visUnit.id);
  });

  popoverScrollBodyEl.querySelectorAll('[data-unload]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!visUnit) return;
      uiState.selectedUnitId = visUnit.id;
      uiState.pendingUnloadIdx = Number(btn.dataset.unload);
      uiState.wagonDropTiles = getWagonDropTiles(state, visUnit.id);
      uiState.popoverOpen = false;
      syncTilePopoverPosition();
      addLog('Tap a highlighted yellow adjacent square to unload unit.');
    });
  });

  document.getElementById('waitAllRegimentBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    waitAllRegimentQueue();
  });

  document.getElementById('undoRegimentMarchBtn')?.addEventListener('click', () => {
    performUndoRegimentMarch();
  });

  document.getElementById('undoMoveBtn')?.addEventListener('click', () => {
    performUndoMove();
  });

  document.getElementById('waitUnitBtn')?.addEventListener('click', () => {
    if (!visUnit) return;
    const wasHarvesting = Boolean(visUnit.type === 'villager' && visUnit.harvesting);
    if (waitUnit(state, visUnit.id)) {
      if (wasHarvesting) {
        vfx.addFloatingText(x, y, 'Stopped', '#cbd5e1', 0.92);
        addLog(`Villager stopped gathering and waited at [${x}, ${y}].`);
      }
    }
    if (uiState.regimentQueue.length > 0) {
      advanceRegimentQueue();
      return;
    }
    selectTile(x, y, { activateEntity: false, openPopover: false });
  });

  document.getElementById('armSacrificeUnitBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    if (!visUnit) return;
    uiState.confirmingSacrificeUnitId = visUnit.id;
    renderTilePopover(myTurn);
    syncTilePopoverPosition();
  });

  document.getElementById('confirmSacrificeUnitBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    if (!visUnit) return;
    performPlayerSacrifice(visUnit.id);
  });

  document.getElementById('cancelSacrificeUnitBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    uiState.confirmingSacrificeUnitId = null;
    uiState.mapSacrificeUnitId = null;
    syncSacrificePopupPosition();
    renderTilePopover(myTurn);
    syncTilePopoverPosition();
  });

  popoverScrollBodyEl.querySelectorAll('[data-spawn]').forEach(btn => {
    btn.addEventListener('click', () => {
      const uKey = btn.dataset.spawn;
      const res = spawnUnit(state, 1, x, y, uKey);
      if (res.ok) {
        vfx.spawnBurst(x, y, 'dust');
        addLog(`Trained ${UNIT_TYPES[uKey].name} at [${x}, ${y}].`);
        const keepMarketOpen = bldg && (bldg.type === 'hq' || bldg.type === 'town');
        selectTile(x, y, {
          activateEntity: false,
          openPopover: Boolean(keepMarketOpen),
          preferredTab: 'building'
        });
      } else if (res.reason) {
        addLog(res.reason);
      }
    });
  });

  document.getElementById('spawnDonkeyBtn')?.addEventListener('click', () => {
    const res = startDonkeySpawn(state, 1);
    if (res.ok) {
      vfx.spawnBurst(x, y, 'dust');
      vfx.addFloatingText(x, y, `🫏 ${res.turnsLeft}d`, '#fde047', 1.0);
      addLog(`Started spawning Trade Donkey at Headquarters (arrives in ${res.turnsLeft} days).`);
      selectTile(x, y, {
        activateEntity: false,
        openPopover: true,
        preferredTab: 'building'
      });
    } else if (res.reason) {
      addLog(res.reason);
    }
  });

  popoverScrollBodyEl.querySelectorAll('[data-trade]').forEach(btn => {
    btn.addEventListener('click', () => {
      const btnRect = btn.getBoundingClientRect();
      const res = executeMarketTrade(state, 1, btn.dataset.trade);
      if (res.ok) {
        spawnMarketGainFloater(btnRect, res.offer.get);
        addLog(`Market: exchanged ${res.offer.giveAmt} ${res.offer.give} for +1 ${res.offer.get}.`);
        refreshHud();
      }
    });
  });

  document.getElementById('convertToGateBtn')?.addEventListener('click', () => {
    const res = convertWallToGate(state, 1, x, y);
    if (res.ok) {
      vfx.spawnBurst(x, y, 'dust');
      addLog(`Converted Stone Wall at [${x}, ${y}] into a ${res.orientation} Wall Gate.`);
      refreshHud();
    } else if (res.reason) {
      addLog(res.reason);
    }
  });

  document.getElementById('convertToWallBtn')?.addEventListener('click', () => {
    const res = convertGateToWall(state, 1, x, y);
    if (res.ok) {
      vfx.spawnBurst(x, y, 'dust');
      addLog(`Sealed Wall Gate at [${x}, ${y}] back into a Stone Wall.`);
      refreshHud();
    }
  });

  document.getElementById('flipGateBtn')?.addEventListener('click', () => {
    const res = flipGateOrientation(state, 1, x, y);
    if (res.ok) {
      addLog(`Gate orientation set to ${res.orientation}.`);
      refreshHud();
    }
  });

  document.getElementById('flipWallBtn')?.addEventListener('click', () => {
    const res = flipWallOrientation(state, 1, x, y);
    if (res.ok) {
      addLog(`Wall orientation flipped to ${res.label}.`);
      refreshHud();
    }
  });

  document.getElementById('armDemolishBldgBtn')?.addEventListener('click', () => {
    if (!bldg) return;
    uiState.confirmingDemolishBuildingId = bldg.id;
    renderTilePopover(myTurn);
    popoverScrollBodyEl.scrollTop = popoverScrollBodyEl.scrollHeight;
    syncTilePopoverPosition();
  });

  document.getElementById('confirmDemolishBldgBtn')?.addEventListener('click', () => {
    if (!bldg) return;
    const res = demolishBuilding(state, 1, x, y);
    if (res.ok) {
      const popFreed = BUILDING_TYPES[res.demolished.type]?.popCost || 0;
      vfx.spawnBurst(x, y, 'rubble');
      if (popFreed > 0) {
        vfx.addFloatingText(x, y, `-${popFreed} POP`, '#f87171', 1.0);
      }
      addLog(`Demolished ${BUILDING_TYPES[res.demolished.type].name} at [${x}, ${y}].`);
      if (res.popStatus && res.popStatus.overCap) {
        addLog(`⚠️ Population (${res.popStatus.current}/${res.popStatus.cap}) exceeds capacity — 1 turn to build Houses or Towns!`);
      }
      selectTile(x, y, { activateEntity: false, openPopover: false });
    } else if (res.reason) {
      addLog(res.reason);
    }
  });

  document.getElementById('cancelDemolishBldgBtn')?.addEventListener('click', () => {
    uiState.confirmingDemolishBuildingId = null;
    renderTilePopover(myTurn);
    syncTilePopoverPosition();
  });
}

function buildArmyTimelineSvg(timeline, p1Color, p2Color) {
  const pts = Array.isArray(timeline) && timeline.length > 0
    ? timeline
    : [{ day: 1, p1Value: 60, p2Value: 60, events: [] }];
  const W = 520;
  const H = 152;
  const padL = 38;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  let maxVal = 80;
  for (const pt of pts) {
    maxVal = Math.max(maxVal, pt.p1Value || 0, pt.p2Value || 0);
  }
  maxVal = Math.ceil(maxVal / 20) * 20;

  const xForIdx = idx =>
    pts.length <= 1 ? padL + plotW * 0.5 : padL + (idx / (pts.length - 1)) * plotW;
  const yForVal = v => padT + plotH - (Math.max(0, v) / maxVal) * plotH;

  const p1Coords = pts.map((pt, i) => `${xForIdx(i).toFixed(1)},${yForVal(pt.p1Value).toFixed(1)}`);
  const p2Coords = pts.map((pt, i) => `${xForIdx(i).toFixed(1)},${yForVal(pt.p2Value).toFixed(1)}`);

  const p1Area =
    pts.length > 1
      ? `M ${xForIdx(0).toFixed(1)},${(padT + plotH).toFixed(1)} L ${p1Coords.join(' L ')} L ${xForIdx(
          pts.length - 1
        ).toFixed(1)},${(padT + plotH).toFixed(1)} Z`
      : '';

  const gridLines = [0, 0.5, 1]
    .map(frac => {
      const y = (padT + plotH * (1 - frac)).toFixed(1);
      const label = Math.round(maxVal * frac);
      return `
        <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(226,212,183,0.13)" stroke-dasharray="3,3" />
        <text x="${padL - 6}" y="${Number(y) + 3.5}" text-anchor="end" fill="#9ca3af" font-size="10" font-weight="700">${label}</text>
      `;
    })
    .join('');

  const tickStep = Math.max(1, Math.ceil(pts.length / 7));
  const xTicks = pts
    .map((pt, i) => {
      if (i !== 0 && i !== pts.length - 1 && i % tickStep !== 0) return '';
      const x = xForIdx(i).toFixed(1);
      return `<text x="${x}" y="${H - 7}" text-anchor="middle" fill="#cbd5e1" font-size="10" font-weight="700">D${pt.day}</text>`;
    })
    .join('');

  const dots = pts
    .map((pt, i) => {
      const x = xForIdx(i).toFixed(1);
      const y1 = yForVal(pt.p1Value).toFixed(1);
      const y2 = yForVal(pt.p2Value).toFixed(1);
      const hasEv = Array.isArray(pt.events) && pt.events.length > 0;
      const r = hasEv ? 4.3 : pts.length <= 14 ? 3 : 2.2;
      return `
        <circle cx="${x}" cy="${y2}" r="${r}" fill="${p2Color}" stroke="#0b1018" stroke-width="1.2" />
        <circle cx="${x}" cy="${y1}" r="${r}" fill="${p1Color}" stroke="#0b1018" stroke-width="1.2" />
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Army Value per Day Chart">
      ${gridLines}
      ${p1Area ? `<path d="${p1Area}" fill="${p1Color}" fill-opacity="0.11" />` : ''}
      ${
        pts.length > 1
          ? `<polyline fill="none" stroke="${p2Color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" points="${p2Coords.join(' ')}" />
             <polyline fill="none" stroke="${p1Color}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round" points="${p1Coords.join(' ')}" />`
          : ''
      }
      ${dots}
      ${xTicks}
    </svg>
  `;
}

function openWarLedgerModal(isGameOver = false) {
  if (!state) return;
  recordTimelineSnapshot(state);
  uiState.popoverOpen = false;
  syncTilePopoverPosition();

  const modal = document.getElementById('victoryModal');
  const title = document.getElementById('victoryTitle');
  const desc = document.getElementById('victoryDesc');
  const closeBtn = document.getElementById('closeWarLedgerBtn');
  const footerActions = document.getElementById('victoryFooterActions');

  const p1 = state.players[1];
  const p2 = state.players[2];
  const p1Fac = FACTIONS[p1.faction];
  const p2Fac = FACTIONS[p2.faction];
  const diffDef = AI_DIFFICULTIES[state.aiDifficulty || 'skirmish'] || AI_DIFFICULTIES.skirmish;
  const styleDef = AI_PLAYSTYLES[state.aiPlaystyle || 'balanced'] || AI_PLAYSTYLES.balanced;

  if (isGameOver && state.winner) {
    title.textContent = state.winner === 1 ? 'Glorious Victory!' : 'Defeat';
    title.style.color = state.winner === 1 ? '#fde047' : '#f87171';
    desc.textContent = `${state.winReason} · Day ${state.day} (${diffDef.label} · ${styleDef.label} AI)`;
    if (closeBtn) closeBtn.style.display = 'none';
    if (footerActions) footerActions.style.display = 'flex';
  } else {
    title.textContent = `War Ledger — Day ${state.day}`;
    title.style.color = 'var(--accent-gold-bright)';
    desc.textContent = `${p1Fac.name} vs. ${p2Fac.name} (${diffDef.label} · ${styleDef.label} AI)`;
    if (closeBtn) closeBtn.style.display = 'inline-flex';
    if (footerActions) footerActions.style.display = state.winner ? 'flex' : 'none';
  }

  const p1Color = '#fbbf24';
  const p2Color = '#f87171';

  const legendEl = document.getElementById('warLedgerLegend');
  if (legendEl) {
    legendEl.innerHTML = `
      <span style="color:${p1Color};"><i class="ledger-legend-dot" style="background:${p1Color};"></i>You (${escapeHtml(p1Fac.name)})</span>
      <span style="color:${p2Color};"><i class="ledger-legend-dot" style="background:${p2Color};"></i>AI (${escapeHtml(p2Fac.name)})</span>
    `;
  }

  const stats = state.stats || { 1: {}, 2: {}, timeline: [] };
  const svgWrap = document.getElementById('warLedgerSvgWrap');
  if (svgWrap) {
    svgWrap.innerHTML = buildArmyTimelineSvg(stats.timeline, p1Color, p2Color);
  }

  const milestonesEl = document.getElementById('warLedgerMilestones');
  if (milestonesEl) {
    const chips = [];
    for (const pt of stats.timeline || []) {
      for (const ev of pt.events || []) {
        chips.push(
          `<span class="ledger-milestone-chip ${ev.team === 2 ? 'enemy' : ''}">D${pt.day}: ${escapeHtml(ev.label)}</span>`
        );
      }
    }
    milestonesEl.innerHTML =
      chips.length > 0
        ? chips.slice(-8).join('')
        : `<span style="font-size:0.71rem;color:var(--text-muted);">Turning points (Commander Powers &amp; razed structures) appear here as the war unfolds.</span>`;
  }

  const p1Head = document.getElementById('ledgerPlayerColHead');
  const p2Head = document.getElementById('ledgerAiColHead');
  if (p1Head) p1Head.textContent = `You (${p1Fac.name})`;
  if (p2Head) p2Head.textContent = `AI (${p2Fac.name})`;

  const s1 = stats[1] || {};
  const s2 = stats[2] || {};
  const h1 = s1.harvested || { coin: 0, wood: 0, coin2: 0, meat: 0 };
  const h2 = s2.harvested || { coin: 0, wood: 0, meat: 0 };
  const tot1 = (h1.coin || 0) + (h1.wood || 0) + (h1.meat || 0);
  const tot2 = (h2.coin || 0) + (h2.wood || 0) + (h2.meat || 0);

  const rows = [
    [
      'Total Harvested (🪙/🪵/🥩)',
      `${tot1} (${h1.coin || 0}🪙 ${h1.wood || 0}🪵 ${h1.meat || 0}🥩)`,
      `${tot2} (${h2.coin || 0}🪙 ${h2.wood || 0}🪵 ${h2.meat || 0}🥩)`
    ],
    ['Units Trained / Lost', `${s1.unitsTrained || 0} / ${s1.unitsLost || 0}`, `${s2.unitsTrained || 0} / ${s2.unitsLost || 0}`],
    ['Buildings Built / Razed', `${s1.buildingsBuilt || 0} / ${s1.buildingsRazed || 0}`, `${s2.buildingsBuilt || 0} / ${s2.buildingsRazed || 0}`],
    ['Combat Damage Dealt', `${s1.damageDealt || 0} HP`, `${s2.damageDealt || 0} HP`],
    ['Commander Powers Used', `${s1.powersUsed || 0}`, `${s2.powersUsed || 0}`]
  ];

  const tbody = document.getElementById('warLedgerTableBody');
  if (tbody) {
    tbody.innerHTML = rows
      .map(
        ([metric, v1, v2]) => `
        <tr>
          <td class="ledger-metric-col">${escapeHtml(metric)}</td>
          <td class="ledger-val-col" style="color:#fde68a;">${escapeHtml(v1)}</td>
          <td class="ledger-val-col" style="color:#fecaca;">${escapeHtml(v2)}</td>
        </tr>`
      )
      .join('');
  }

  modal.classList.add('open');
}

function checkAndShowVictory() {
  if (!state.winner) return false;
  openWarLedgerModal(true);
  return true;
}

function showTurnStartPopups(team) {
  const { visibleTiles } = computeVisibility(state, 1);
  let sproutCount = 0;
  let matureCount = 0;
  let recoverCount = 0;

  for (const ev of state.turnEvents) {
    if (ev.type === 'harvest') {
      const icon = ev.resource === 'meat' ? '🥩' : ev.resource === 'wood' ? '🪵' : '🪙';
      if (team === 1) vfx.addFloatingText(ev.x, ev.y, `+1 ${icon}`, '#4ade80', 0.9);
    } else if (ev.type === 'resource_depleted' && team === 1) {
      vfx.spawnBurst(ev.x, ev.y, 'dust');
      vfx.addFloatingText(ev.x, Math.max(0, ev.y - 0.32), 'Depleted!', '#fb923c', 1.0);
      const prevName = TERRAIN_TYPES[ev.prevTerrain]?.name || 'Resource';
      const nextName = TERRAIN_TYPES[ev.newTerrain]?.name || 'Prairie';
      addLog(`⛏️ ${prevName} at [${ev.x}, ${ev.y}] exhausted and became ${nextName}.`);
    } else if (ev.type === 'nature_sprout' && team === 1) {
      sproutCount++;
      if (!state.fogOfWar || visibleTiles.has(`${ev.x},${ev.y}`)) {
        vfx.addFloatingText(ev.x, ev.y, '🌱 Sprouted', '#bef264', 0.85);
      }
    } else if (ev.type === 'nature_mature' && team === 1) {
      matureCount++;
      if (!state.fogOfWar || visibleTiles.has(`${ev.x},${ev.y}`)) {
        vfx.spawnBurst(ev.x, ev.y, 'sparks');
        vfx.addFloatingText(ev.x, ev.y, '🌿 Matured!', '#86efac', 0.95);
      }
    } else if (ev.type === 'nature_recover' && team === 1) {
      recoverCount++;
      if (!state.fogOfWar || visibleTiles.has(`${ev.x},${ev.y}`)) {
        vfx.addFloatingText(ev.x, ev.y, `+${ev.amount} 🌿`, '#86efac', 0.85);
      }
    } else if (ev.type === 'heal') {
      if (team === 1) vfx.addFloatingText(ev.x, ev.y, `+${ev.amount} HP`, '#38bdf8', 0.9);
    } else if (ev.type === 'build_complete') {
      if (team === 1) {
        vfx.spawnBurst(ev.x, ev.y, 'dust');
        addLog(`${BUILDING_TYPES[ev.buildingType].name} finished construction at [${ev.x}, ${ev.y}]! Villager is free.`);
      }
    } else if (ev.type === 'repair_complete') {
      if (team === 1) {
        vfx.spawnBurst(ev.x, ev.y, 'sparks');
        vfx.addFloatingText(ev.x, ev.y, `🔧 +${ev.restored} HP`, '#4ade80', 1.0);
        addLog(`${BUILDING_TYPES[ev.buildingType].name} repaired to full HP at [${ev.x}, ${ev.y}]! Villager is free.`);
      }
    } else if (ev.type === 'donkey_spawn' && team === 1) {
      vfx.spawnBurst(ev.x, ev.y, 'dust');
      vfx.addFloatingText(ev.x, ev.y, '🫏 Caravan Ready!', '#fde047', 1.05);
      addLog(`🫏 Trade Donkey departed Headquarters carrying +${ev.reward || 2} Coin cargo!`);
    } else if (ev.type === 'donkey_deliver' && team === 1) {
      vfx.spawnBurst(ev.x, ev.y, 'sparks');
      vfx.addFloatingText(ev.x, Math.max(0, ev.y - 0.25), `🫏 +${ev.amount} 🪙`, '#fde047', 1.15);
      const hubLabel = ev.hubType === 'hq' ? 'Headquarters' : 'Town';
      addLog(`🫏 Trade Donkey completed route to ${hubLabel} for +${ev.amount} Coin!`);
    } else if (ev.type === 'academy_complete' && team === 1) {
      vfx.spawnBurst(ev.x, ev.y, 'sparks');
      vfx.addFloatingText(ev.x, Math.max(0, ev.y - 0.3), '🏛️ +1 📜 Scroll!', '#fcd34d', 1.2);
      addLog(`🏛️ Grand Academy completed! +1 Scroll awarded (next Scroll in ${ev.nextInDays || 3}d).`);
    } else if (ev.type === 'scroll_awarded' && team === 1) {
      vfx.spawnBurst(ev.x, ev.y, 'sparks');
      vfx.addFloatingText(ev.x, Math.max(0, ev.y - 0.25), '+1 📜 Scroll!', '#fcd34d', 1.15);
      addLog(`📜 Grand Academy awarded +1 Scroll! (${ev.scrolls} available · next in ${ev.nextInDays}d).`);
    } else if (ev.type === 'research_complete' && team === 1) {
      const acB = state.buildings.find(b => b.team === 1 && b.type === 'grand_academy');
      if (acB) {
        vfx.spawnBurst(acB.x, acB.y, 'sparks');
        vfx.addFloatingText(acB.x, Math.max(0, acB.y - 0.35), `✨ ${ev.techName}!`, '#38bdf8', 1.2);
      }
      addLog(`✨ Research Complete: ${ev.techName}! Benefits applied retroactively.`);
    } else if (ev.type === 'pasture_regen' && team === 1) {
      vfx.addFloatingText(ev.x, ev.y, `+${ev.amount} 🐑`, '#86efac', 0.85);
    } else if (ev.type === 'over_cap_grace' && team === 1) {
      addLog(`⚠️ Over Population Cap (${ev.current}/${ev.cap}) — 1 Turn Grace to build Houses or Towns!`);
    } else if (ev.type === 'must_sacrifice' && team === 1) {
      addLog(`🔥 Over-capacity grace expired (${ev.current}/${ev.cap})! Sacrifice ${ev.deficit} unit${ev.deficit === 1 ? '' : 's'} to begin your turn.`);
    }
  }

  if (team === 1 && (sproutCount > 0 || matureCount > 0 || recoverCount > 0)) {
    const notes = [];
    if (sproutCount > 0) notes.push(`${sproutCount} baby tile${sproutCount === 1 ? '' : 's'} sprouted`);
    if (matureCount > 0) notes.push(`${matureCount} matured to full 10/10 yield`);
    if (recoverCount > 0) notes.push(`${recoverCount} harvested grove${recoverCount === 1 ? '' : 's'} recovered +3`);
    addLog(`🌿 Nature Cycle: ${notes.join(' · ')}.`);
  }
}

// ==================== BOTTOM CONTROLS & MENU DRAWER ====================
const nextUnitCursors = { civilian: 0, military: 0 };

function focusNextUnitByCategory(category) {
  if (!state || state.activeTeam !== 1 || aiPlaybackRunning || state.winner) return;
  commitMovedUnitsToWait();
  const avail = getAvailablePlayerUnits(category);
  if (avail.length === 0) {
    clearSelectionModes();
    refreshHud();
    return;
  }

  closeMenuDrawer();
  uiState.wallBuildMode = false;
  uiState.wallBuilderUnitId = null;
  uiState.wallBlueprintTiles = [];
  uiState.wallValidTiles = null;

  let pickIdx = 0;
  const curIdx = avail.findIndex(u => u.id === uiState.selectedUnitId);
  if (curIdx >= 0) {
    pickIdx = (curIdx + 1) % avail.length;
  } else {
    pickIdx = (nextUnitCursors[category] || 0) % avail.length;
  }
  nextUnitCursors[category] = pickIdx + 1;

  const target = avail[pickIdx];
  const minFocusZoom = getDefaultGameplayZoom(state.size);
  const focusZoom = Math.max(renderer.camera.zoom, minFocusZoom);
  const now = performance.now();
  uiState.focusPulse = {
    x: target.x,
    y: target.y,
    start: now,
    until: now + 1150
  };
  renderer.animateToTile(target.x, target.y, focusZoom, 260);
  updateZoomReadout();
  selectTile(target.x, target.y, { activateEntity: true, openPopover: 'auto' });
}

document.getElementById('nextCivBtn')?.addEventListener('click', () => {
  focusNextUnitByCategory('civilian');
});

document.getElementById('nextMilBtn')?.addEventListener('click', () => {
  focusNextUnitByCategory('military');
});

document.getElementById('powerBtn').addEventListener('click', async () => {
  if (!state || state.activeTeam !== 1 || aiPlaybackRunning) return;
  const prePowerUnits = new Map(
    state.units.map(u => [u.id, { ...u, isBuilding: false, cargo: Array.isArray(u.cargo) ? [...u.cargo] : [] }])
  );
  const res = activateCommanderPower(state, 1);
  if (res.ok) {
    const hq = state.buildings.find(b => b.team === 1 && b.type === 'hq');
    if (hq) vfx.addFloatingText(hq.x, hq.y, `${res.powerName.toUpperCase()}!`, '#fde047', 1.2);
    addLog(`Activated Commander Power: ${res.powerName}!`);
    if (Array.isArray(res.towerEvents) && res.towerEvents.length > 0) {
      holdUnitPlaybackDiffs(prePowerUnits);
      const vis = computeVisibility(state, 1);
      aiPlaybackRunning = true;
      refreshHud();
      try {
        await playTowerAutoFireEvents(res.towerEvents, vis.visibleTiles);
      } finally {
        vfx.clearPlaybackOverrides();
        aiPlaybackRunning = false;
      }
      if (checkAndShowVictory()) {
        refreshHud();
        return;
      }
    }
    selectTile(uiState.selectedTile.x, uiState.selectedTile.y, {
      activateEntity: true,
      openPopover: uiState.popoverOpen
    });
  }
});

// Menu Drawer Open / Close / Read Me / War Ledger / Restart
menuToggleBtn?.addEventListener('click', () => {
  if (menuDrawerEl?.classList.contains('open')) {
    closeMenuDrawer();
  } else {
    openMenuDrawer();
  }
});
document.getElementById('closeMenuDrawerBtn')?.addEventListener('click', closeMenuDrawer);
menuDrawerBackdropEl?.addEventListener('click', closeMenuDrawer);

document.getElementById('openReadmeBtn')?.addEventListener('click', () => {
  closeMenuDrawer();
  document.getElementById('readmeModal')?.classList.add('open');
});
document.getElementById('closeReadmeBtn')?.addEventListener('click', () => {
  document.getElementById('readmeModal')?.classList.remove('open');
});
document.getElementById('readmeModal')?.addEventListener('click', e => {
  if (e.target.id === 'readmeModal') {
    e.currentTarget.classList.remove('open');
  }
});

document.getElementById('openWarLedgerBtn')?.addEventListener('click', () => {
  closeMenuDrawer();
  openWarLedgerModal(Boolean(state && state.winner));
});
document.getElementById('closeWarLedgerBtn')?.addEventListener('click', () => {
  document.getElementById('victoryModal')?.classList.remove('open');
});

restartMatchBtn?.addEventListener('click', () => {
  restartMatchBtn.style.display = 'none';
  restartConfirmRow?.classList.add('open');
});
document.getElementById('cancelRestartBtn')?.addEventListener('click', () => {
  restartConfirmRow?.classList.remove('open');
  if (restartMatchBtn) restartMatchBtn.style.display = '';
});
document.getElementById('confirmRestartBtn')?.addEventListener('click', () => {
  restartCurrentCampaign();
});
document.getElementById('victoryRestartBtn')?.addEventListener('click', () => {
  restartCurrentCampaign();
});

// ==================== 3-SLOT MANUAL SAVE / LOAD ====================
const SAVE_KEY_PREFIX = 'empire_wars_save_slot_';

function readSaveSlot(slotNum) {
  try {
    const raw = window.localStorage.getItem(`${SAVE_KEY_PREFIX}${slotNum}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.gameState) return null;
    return parsed;
  } catch {
    return null;
  }
}

function formatSaveTimestamp(isoStr) {
  try {
    const d = new Date(isoStr);
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

function setSaveModalStatus(msg, isError = false) {
  const pill = document.getElementById('saveModalStatus');
  if (!pill) return;
  pill.textContent = msg;
  pill.style.color = isError ? '#f87171' : '#86efac';
}

function saveToSlot(slotNum) {
  if (!state || aiPlaybackRunning) return;
  try {
    const p1 = state.players[1];
    const p2 = state.players[2];
    const payload = {
      slot: slotNum,
      savedAt: new Date().toISOString(),
      summary: {
        playerFaction: p1.faction,
        aiFaction: p2.faction,
        day: state.day,
        size: state.size,
        mapDensity: state.mapDensity || 'medium',
        unitCount: state.units.filter(u => u.team === 1).length,
        resources: { ...p1.resources }
      },
      camera: {
        zoom: renderer.camera.zoom,
        panX: renderer.camera.panX,
        panY: renderer.camera.panY
      },
      selectedTile: { ...uiState.selectedTile },
      logs: logs.slice(0, 16),
      gameState: serializeGameState(state)
    };
    window.localStorage.setItem(`${SAVE_KEY_PREFIX}${slotNum}`, JSON.stringify(payload));
    setSaveModalStatus(`✓ Saved to Slot ${slotNum}`);
    addLog(`Saved campaign to Slot ${slotNum} (Day ${state.day}).`);
    renderSaveSlotsModal();
  } catch (err) {
    console.error('Save failed:', err);
    setSaveModalStatus('Storage full or unavailable', true);
  }
}

function loadFromSlot(slotNum) {
  if (aiPlaybackRunning) return;
  const saved = readSaveSlot(slotNum);
  if (!saved) {
    setSaveModalStatus(`Slot ${slotNum} is empty`, true);
    return;
  }
  const hydrated = deserializeGameState(saved.gameState);
  if (!hydrated) {
    setSaveModalStatus(`Slot ${slotNum} save data invalid`, true);
    return;
  }

  state = hydrated;
  uiState.wallBuildMode = false;
  uiState.wallBuilderUnitId = null;
  uiState.wallBlueprintTiles = [];
  uiState.wallValidTiles = null;
  clearSelectionModes();
  closeMenuDrawer();

  logs.length = 0;
  if (Array.isArray(saved.logs)) {
    for (let i = saved.logs.length - 1; i >= 0; i--) {
      addLog(saved.logs[i]);
    }
  }

  renderer.syncWorldSize(state.size);
  if (saved.camera && typeof saved.camera.zoom === 'number') {
    renderer.cameraTween = null;
    renderer.camera.zoom = saved.camera.zoom;
    renderer.camera.panX = Number(saved.camera.panX) || 0;
    renderer.camera.panY = Number(saved.camera.panY) || 0;
    renderer.clampCamera();
  } else {
    focusCameraOnStartingBase();
  }
  updateZoomReadout();

  syncSwitchUI(document.getElementById('toggleFogBtn'), state.fogOfWar);
  document.getElementById('victoryModal').classList.remove('open');
  document.getElementById('saveModal').classList.remove('open');

  const focusTile =
    saved.selectedTile &&
    saved.selectedTile.x >= 0 &&
    saved.selectedTile.x < state.size &&
    saved.selectedTile.y >= 0 &&
    saved.selectedTile.y < state.size
      ? saved.selectedTile
      : state.units.find(u => u.team === 1) || { x: 2, y: state.size - 3 };

  addLog(`Loaded campaign from Slot ${slotNum} (Day ${state.day}).`);
  showTurnBanner(state.day);
  selectTile(focusTile.x, focusTile.y, { activateEntity: false, openPopover: false });
}

function clearSaveSlot(slotNum) {
  try {
    window.localStorage.removeItem(`${SAVE_KEY_PREFIX}${slotNum}`);
    setSaveModalStatus(`Cleared Slot ${slotNum}`);
    renderSaveSlotsModal();
  } catch {
    setSaveModalStatus('Unable to clear slot', true);
  }
}

function renderSaveSlotsModal() {
  const container = document.getElementById('saveSlotsContainer');
  if (!container) return;
  const canSaveNow = Boolean(state && !aiPlaybackRunning && state.activeTeam === 1 && !state.winner);

  const cards = [];
  for (let slot = 1; slot <= SAVE_SLOT_COUNT; slot++) {
    const saved = readSaveSlot(slot);
    if (!saved || !saved.summary) {
      cards.push(`
        <div class="save-slot-card" data-slot-card="${slot}">
          <div class="save-slot-meta">
            <div class="save-slot-portrait" style="display:flex;align-items:center;justify-content:center;font-weight:900;color:var(--text-muted);font-size:0.9rem;">
              #${slot}
            </div>
            <div>
              <div style="font-weight:800;font-size:0.88rem;color:var(--text-ivory);">Slot ${slot} · Empty</div>
              <div style="font-size:0.73rem;color:var(--text-muted);margin-top:2px;">No campaign saved in this slot yet.</div>
            </div>
          </div>
          <div class="save-slot-actions">
            <button type="button" class="btn btn-gold" data-save-slot="${slot}" ${!canSaveNow ? 'disabled' : ''}>Save Here</button>
          </div>
        </div>
      `);
    } else {
      const s = saved.summary;
      const pFac = FACTIONS[s.playerFaction] || FACTIONS.egyptians;
      const aiFac = FACTIONS[s.aiFaction] || FACTIONS.greeks;
      const timeLabel = formatSaveTimestamp(saved.savedAt);
      const res = s.resources || { meat: 0, wood: 0, coin: 0 };
      cards.push(`
        <div class="save-slot-card occupied" data-slot-card="${slot}">
          <div class="save-slot-meta">
            <img class="save-slot-portrait" src="./assets/sprites/${pFac.portrait}" alt="${escapeHtml(pFac.name)}" />
            <div>
              <div style="font-weight:800;font-size:0.86rem;color:var(--accent-gold-bright);">
                Slot ${slot} · Day ${s.day} (${escapeHtml(pFac.name)} vs. ${escapeHtml(aiFac.name)})
              </div>
              <div style="font-size:0.73rem;color:var(--text-sand);margin-top:2px;">
                ${s.size}×${s.size} · ${s.unitCount || 0} units · ${res.meat}🥩 ${res.wood}🪵 ${res.coin}🪙
              </div>
              <div style="font-size:0.68rem;color:var(--text-muted);margin-top:2px;">
                Saved ${escapeHtml(timeLabel)}
              </div>
            </div>
          </div>
          <div class="save-slot-actions">
            <button type="button" class="btn btn-emerald" data-load-slot="${slot}" ${aiPlaybackRunning ? 'disabled' : ''}>Load</button>
            <button type="button" class="btn" data-save-slot="${slot}" ${!canSaveNow ? 'disabled' : ''}>Overwrite</button>
            <button type="button" class="btn btn-danger" data-clear-slot="${slot}">Clear</button>
          </div>
        </div>
      `);
    }
  }

  container.innerHTML = cards.join('');

  container.querySelectorAll('[data-save-slot]').forEach(btn => {
    btn.addEventListener('click', () => saveToSlot(Number(btn.dataset.saveSlot)));
  });
  container.querySelectorAll('[data-load-slot]').forEach(btn => {
    btn.addEventListener('click', () => loadFromSlot(Number(btn.dataset.loadSlot)));
  });
  container.querySelectorAll('[data-clear-slot]').forEach(btn => {
    btn.addEventListener('click', () => clearSaveSlot(Number(btn.dataset.clearSlot)));
  });
}

document.getElementById('saveLoadBtn').addEventListener('click', () => {
  closeMenuDrawer();
  setSaveModalStatus('');
  renderSaveSlotsModal();
  document.getElementById('saveModal').classList.add('open');
});
document.getElementById('closeSaveModalBtn').addEventListener('click', () => {
  document.getElementById('saveModal').classList.remove('open');
});

function holdUnitPlaybackDiffs(preUnitSnapshots) {
  const postUnitIds = new Set(state.units.map(u => u.id));
  for (const u of state.units) {
    const snap = preUnitSnapshots.get(u.id);
    if (snap && snap.hp !== u.hp) {
      vfx.setPlaybackHp(u.id, snap.hp, false);
    }
  }
  for (const [id, snap] of preUnitSnapshots.entries()) {
    if (!postUnitIds.has(id)) {
      vfx.addPlaybackGhost(snap, false);
      vfx.setPlaybackHp(id, snap.hp, false);
    }
  }
}

async function playTowerAutoFireEvents(towerEvents, visibleTiles) {
  for (const tev of towerEvents) {
    const cr = tev?.combatResult;
    if (!cr) continue;
    const isPlayerTower = tev.team === 1;
    const involvesPlayer =
      isPlayerTower ||
      cr.defenderTeam === 1 ||
      visibleTiles.has(`${cr.targetX},${cr.targetY}`) ||
      visibleTiles.has(`${cr.fromX},${cr.fromY}`);
    if (involvesPlayer) {
      await renderer.panToBattleFocus(cr.fromX, cr.fromY, cr.targetX, cr.targetY);
      uiState.selectedTile = { x: cr.targetX, y: cr.targetY };
      renderTopTerrainBar();
      await playCombatSequence(cr);
    } else {
      vfx.applyCombatPlaybackResult(cr);
    }
    const defName = cr.isBuilding
      ? BUILDING_TYPES[cr.defenderType]?.name || 'Structure'
      : UNIT_TYPES[cr.defenderType]?.name || 'Unit';
    if (cr.lootedCoins > 0) {
      if (isPlayerTower) {
        vfx.addFloatingText(cr.targetX, Math.max(0, cr.targetY - 0.35), `+${cr.lootedCoins} 🪙 Plundered!`, '#fde047', 1.1);
        addLog(`🏰 Guard Tower destroyed enemy Trade Donkey and plundered +${cr.lootedCoins} Coin!`);
      } else {
        vfx.addFloatingText(cr.targetX, Math.max(0, cr.targetY - 0.35), `AI +${cr.lootedCoins} 🪙 Plundered!`, '#f87171', 1.1);
        addLog(`🏰 AI Guard Tower destroyed your Trade Donkey and plundered +${cr.lootedCoins} Coin!`);
      }
    } else {
      addLog(
        `🏰 ${isPlayerTower ? 'Guard Tower' : 'AI Guard Tower'} auto-fired at ${defName} for -${cr.damage} HP${
          cr.defenderDestroyed ? ' (KO!)' : ''
        }.`
      );
    }
  }
}

document.getElementById('endTurnBtn').addEventListener('click', async () => {
  if (!state || state.activeTeam !== 1 || aiPlaybackRunning || state.winner) return;
  const endCheck = canEndTurn(state, 1);
  if (!endCheck.ok) {
    addLog(endCheck.reason);
    refreshHud();
    return;
  }
  if (battleTheater.isActive) battleTheater.skipAll();
  if (vfx.isBusy) vfx.skipActive();

  closeMenuDrawer();
  uiState.wallBuildMode = false;
  uiState.wallBuilderUnitId = null;
  uiState.wallBlueprintTiles = [];
  uiState.wallValidTiles = null;
  commitMovedUnitsToWait();
  clearSelectionModes();

  // Snapshot units before AI turn-start so units damaged/killed by AI Guard Tower auto-fire animate cleanly
  const preAiStartUnits = new Map(
    state.units.map(u => [u.id, { ...u, isBuilding: false, cargo: Array.isArray(u.cargo) ? [...u.cargo] : [] }])
  );

  // Advance to AI Turn (Team 2)
  endTurn(state);
  const aiTurnStartEvents = Array.isArray(state.turnEvents) ? [...state.turnEvents] : [];
  const aiStartTowerEvents = aiTurnStartEvents.filter(ev => ev.type === 'tower_autofire');
  aiPlaybackRunning = true;

  // Synchronously hold AI Donkey at its start tile & hold any units hit by AI start-of-turn Guard Towers
  for (const tev of aiTurnStartEvents) {
    if (tev.type === 'donkey_move' && Array.isArray(tev.path) && tev.path.length > 1) {
      if (!vfx.getPlaybackPosition(tev.unitId)) {
        vfx.setPlaybackPosition(tev.unitId, tev.path[0][0], tev.path[0][1]);
      }
    }
  }
  if (aiStartTowerEvents.length > 0) {
    holdUnitPlaybackDiffs(preAiStartUnits);
  }
  refreshHud();

  try {
    const preAiVis = computeVisibility(state, 1);
    for (const tev of aiTurnStartEvents) {
      if (tev.type === 'donkey_move' && Array.isArray(tev.path) && tev.path.length > 1) {
        const last = tev.path[tev.path.length - 1];
        const anyVis = tev.path.some(([px, py]) => preAiVis.visibleTiles.has(`${px},${py}`));
        if (anyVis && renderer.isPathInViewport(tev.path)) {
          await vfx.playMove(tev.unitId, tev.path);
        }
        vfx.setPlaybackPosition(tev.unitId, last[0], last[1]);
      }
    }
    if (aiStartTowerEvents.length > 0) {
      await playTowerAutoFireEvents(aiStartTowerEvents, preAiVis.visibleTiles);
    }
    vfx.clearPlaybackOverrides();

    if (state.winner) {
      return;
    }

    // Snapshot pre-AI units & buildings so:
    // - newly spawned AI units stay hidden until playback finishes
    // - units/buildings killed during runAiTurn stay visually alive until their attack animation plays out
    // - damaged surviving units/buildings keep their pre-combat HP until the strike lands
    const preAiUnitIds = new Set(state.units.map(u => u.id));
    const preAiUnitSnapshots = new Map(
      state.units.map(u => [u.id, { ...u, isBuilding: false, cargo: Array.isArray(u.cargo) ? [...u.cargo] : [] }])
    );
    const preAiBuildingSnapshots = new Map(
      state.buildings.map(b => [b.id, { ...b, isBuilding: true }])
    );

    const aiEvents = runAiTurn(state);

    // Synchronously pin every moving AI unit to its initial pre-move square before any animation frame runs!
    for (const ev of aiEvents) {
      if (ev.kind === 'move' && Array.isArray(ev.path) && ev.path.length > 1) {
        if (!vfx.getPlaybackPosition(ev.unitId)) {
          vfx.setPlaybackPosition(ev.unitId, ev.path[0][0], ev.path[0][1]);
        }
      }
    }
    const postAiUnitIds = new Set(state.units.map(u => u.id));
    for (const u of state.units) {
      if (!preAiUnitIds.has(u.id)) {
        vfx.hideUnitDuringPlayback(u.id);
      } else {
        const snap = preAiUnitSnapshots.get(u.id);
        if (snap && snap.hp !== u.hp) {
          vfx.setPlaybackHp(u.id, snap.hp, false);
        }
      }
    }
    for (const [id, snap] of preAiUnitSnapshots.entries()) {
      if (!postAiUnitIds.has(id)) {
        vfx.addPlaybackGhost(snap, false);
        vfx.setPlaybackHp(id, snap.hp, false);
      }
    }
    const postAiBuildingIds = new Set(state.buildings.map(b => b.id));
    for (const b of state.buildings) {
      const snap = preAiBuildingSnapshots.get(b.id);
      if (snap && snap.hp !== b.hp) {
        vfx.setPlaybackHp(b.id, snap.hp, true);
      }
    }
    for (const [id, snap] of preAiBuildingSnapshots.entries()) {
      if (!postAiBuildingIds.has(id)) {
        vfx.addPlaybackGhost(snap, true);
        vfx.setPlaybackHp(id, snap.hp, true);
      }
    }

    const { visibleTiles } = computeVisibility(state, 1);

    for (const ev of aiEvents) {
      if (ev.kind === 'power') {
        addLog(`AI activated ${ev.powerName}!`);
      } else if (ev.kind === 'sacrifice') {
        vfx.removePlaybackGhost(ev.unitId, false);
        if (visibleTiles.has(`${ev.x},${ev.y}`) && renderer.isTileInViewport(ev.x, ev.y)) {
          vfx.spawnBurst(ev.x, ev.y, 'dust');
          vfx.addFloatingText(ev.x, ev.y, '-1 POP', '#f87171', 0.9);
        }
        addLog(`AI sacrificed ${UNIT_TYPES[ev.unitType].name} due to housing shortage.`);
      } else if (ev.kind === 'move') {
        // Never pan camera for enemy movement (even in sight); only animate walks visible in current camera view
        const last = ev.path[ev.path.length - 1];
        const anyVis = ev.path.some(([px, py]) => visibleTiles.has(`${px},${py}`));
        if (anyVis && renderer.isPathInViewport(ev.path)) {
          const ghostUnit = !getUnitById(state, ev.unitId) ? preAiUnitSnapshots.get(ev.unitId) || null : null;
          await vfx.playMove(ev.unitId, ev.path, { ghostUnit });
        }
        if (ev.mergedIntoId || ev.loadedIntoWagon) {
          vfx.removePlaybackGhost(ev.unitId, false);
          if (ev.mergedIntoId && ev.newHp) {
            vfx.setPlaybackHp(ev.mergedIntoId, ev.newHp, false);
          }
        } else {
          vfx.setPlaybackPosition(ev.unitId, last[0], last[1]);
        }
      } else if (ev.kind === 'combat') {
        const cr = ev.combatResult;
        const involvesPlayer =
          cr.defenderTeam === 1 ||
          cr.attackerTeam === 1 ||
          visibleTiles.has(`${cr.targetX},${cr.targetY}`) ||
          visibleTiles.has(`${cr.fromX},${cr.fromY}`);
        if (involvesPlayer) {
          await renderer.panToBattleFocus(cr.fromX, cr.fromY, cr.targetX, cr.targetY);
          uiState.selectedTile = { x: cr.targetX, y: cr.targetY };
          renderTopTerrainBar();
          await playCombatSequence(cr);
        } else {
          vfx.applyCombatPlaybackResult(cr);
        }
        if (cr.lootedCoins > 0) {
          vfx.addFloatingText(cr.targetX, Math.max(0, cr.targetY - 0.35), `AI +${cr.lootedCoins} 🪙 Plundered!`, '#f87171', 1.1);
          addLog(`AI destroyed your Trade Donkey and plundered +${cr.lootedCoins} Coin!`);
        } else if (cr.academyDestroyed) {
          vfx.spawnBurst(cr.targetX, cr.targetY, 'explosion');
          vfx.addFloatingText(cr.targetX, Math.max(0, cr.targetY - 0.45), '🔥 Grand Academy Burned!', '#f87171', 1.25);
          addLog('🔥 TRAGEDY! AI burned your Grand Academy — it cannot be rebuilt! Unlocked tech remains active.');
          showEventBanner('🔥 Your Grand Academy Burned!', 'Future research is permanently lost');
        } else {
          addLog(
            `AI ${cr.isTower ? 'Guard Tower' : UNIT_TYPES[cr.attackerType].name} hit ${
              cr.isBuilding ? BUILDING_TYPES[cr.defenderType].name : UNIT_TYPES[cr.defenderType].name
            } for -${cr.damage} HP.`
          );
        }
      }
    }
  } finally {
    vfx.clearPlaybackOverrides();
    aiPlaybackRunning = false;
  }

  if (checkAndShowVictory()) {
    refreshHud();
    return;
  }

  // Snapshot units before Player turn-start so enemies hit by Player Guard Tower auto-fire animate cleanly
  const preP1StartUnits = new Map(
    state.units.map(u => [u.id, { ...u, isBuilding: false, cargo: Array.isArray(u.cargo) ? [...u.cargo] : [] }])
  );

  // Return to Player Turn (Team 1) — keep camera where it landed (never snap/pan back)
  endTurn(state);
  const p1DonkeyMoves = (state.turnEvents || []).filter(
    ev => ev.type === 'donkey_move' && Array.isArray(ev.path) && ev.path.length > 1
  );
  const p1StartTowerEvents = (state.turnEvents || []).filter(ev => ev.type === 'tower_autofire');
  if (p1DonkeyMoves.length > 0 || p1StartTowerEvents.length > 0) {
    for (const dm of p1DonkeyMoves) {
      if (!vfx.getPlaybackPosition(dm.unitId)) {
        vfx.setPlaybackPosition(dm.unitId, dm.path[0][0], dm.path[0][1]);
      }
    }
    if (p1StartTowerEvents.length > 0) {
      holdUnitPlaybackDiffs(preP1StartUnits);
    }
    aiPlaybackRunning = true;
    refreshHud();
    try {
      for (const dm of p1DonkeyMoves) {
        const last = dm.path[dm.path.length - 1];
        if (renderer.isPathInViewport(dm.path)) {
          await vfx.playMove(dm.unitId, dm.path);
        }
        vfx.setPlaybackPosition(dm.unitId, last[0], last[1]);
      }
      if (p1StartTowerEvents.length > 0) {
        const p1Vis = computeVisibility(state, 1);
        await playTowerAutoFireEvents(p1StartTowerEvents, p1Vis.visibleTiles);
      }
    } finally {
      vfx.clearPlaybackOverrides();
      aiPlaybackRunning = false;
    }
  }
  showTurnStartPopups(1);
  if (!checkAndShowVictory()) {
    showTurnBanner(state.day);
  }
  selectTile(uiState.selectedTile.x, uiState.selectedTile.y, { activateEntity: false, openPopover: false });
});

function clampMinimapPosition() {
  if (!minimapWidgetEl || !canvasStage || !minimapCustomPos || !showRadar) return;
  const stageW = canvasStage.clientWidth;
  const stageH = canvasStage.clientHeight;
  if (stageW <= 0 || stageH <= 0) return;
  const w = minimapWidgetEl.offsetWidth || (minimapExpanded ? 206 : 114);
  const h = minimapWidgetEl.offsetHeight || (minimapExpanded ? 230 : 136);
  const pad = 6;
  minimapCustomPos.left = Math.max(pad, Math.min(stageW - w - pad, minimapCustomPos.left));
  minimapCustomPos.top = Math.max(pad, Math.min(stageH - h - pad, minimapCustomPos.top));
  minimapWidgetEl.style.left = `${Math.round(minimapCustomPos.left)}px`;
  minimapWidgetEl.style.top = `${Math.round(minimapCustomPos.top)}px`;
}

function syncMinimapSize() {
  if (minimapWidgetEl) {
    minimapWidgetEl.classList.toggle('expanded', minimapExpanded);
  }
  if (minimapSizeHintEl) {
    minimapSizeHintEl.textContent = minimapExpanded ? '⤡' : '⤢';
  }
  if (minimapCanvasEl) {
    const res = minimapExpanded ? 224 : 128;
    if (minimapCanvasEl.width !== res || minimapCanvasEl.height !== res) {
      minimapCanvasEl.width = res;
      minimapCanvasEl.height = res;
    }
  }
  if (showRadar && minimapCustomPos) {
    clampMinimapPosition();
    setTimeout(() => clampMinimapPosition(), 180);
  }
}

function toggleMinimapExpanded() {
  minimapExpanded = !minimapExpanded;
  syncMinimapSize();
}

function syncMinimapVisibility() {
  if (minimapWidgetEl) {
    minimapWidgetEl.classList.toggle('hidden', !showRadar);
    minimapWidgetEl.classList.remove('collapsed');
  }
  const settingsRadarSwitch = document.getElementById('toggleRadarBtn');
  if (settingsRadarSwitch) {
    syncSwitchUI(settingsRadarSwitch, showRadar);
  }
  syncMinimapSize();
}

function setRadarEnabled(nextVal) {
  showRadar = Boolean(nextVal);
  syncMinimapVisibility();
}

document.getElementById('toggleRadarBtn')?.addEventListener('click', () => {
  setRadarEnabled(!showRadar);
});

// Settings Modal Open / Close
const settingsModalEl = document.getElementById('settingsModal');
function openSettingsModal() {
  closeMenuDrawer();
  syncSwitchUI(document.getElementById('toggleRadarBtn'), showRadar);
  if (state) syncSwitchUI(document.getElementById('toggleFogBtn'), state.fogOfWar);
  syncSwitchUI(document.getElementById('toggleGridBtn'), renderer.showGrid);
  syncSwitchUI(document.getElementById('toggleVoicesBtn'), unitAudio.enabled);
  syncSwitchUI(document.getElementById('toggleBattleAnimBtn'), battleTheater.enabled);
  settingsModalEl?.classList.add('open');
}
function closeSettingsModal() {
  settingsModalEl?.classList.remove('open');
}
document.getElementById('openSettingsBtn')?.addEventListener('click', openSettingsModal);
document.getElementById('closeSettingsModalBtn')?.addEventListener('click', closeSettingsModal);
settingsModalEl?.addEventListener('click', e => {
  if (e.target.id === 'settingsModal') closeSettingsModal();
});

// Drag-anywhere & double-tap-to-resize on Radar header bar (`⠿ RADAR`)
let minimapMoveDrag = null;
let lastMinimapBarTap = { time: 0, x: 0, y: 0 };

minimapDragBarEl?.addEventListener('pointerdown', e => {
  if (!minimapWidgetEl || !canvasStage) return;
  e.preventDefault();
  e.stopPropagation();
  const stageRect = canvasStage.getBoundingClientRect();
  const widgetRect = minimapWidgetEl.getBoundingClientRect();
  minimapMoveDrag = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    offsetX: e.clientX - widgetRect.left,
    offsetY: e.clientY - widgetRect.top,
    initLeft: widgetRect.left - stageRect.left,
    initTop: widgetRect.top - stageRect.top,
    dragged: false
  };
  minimapDragBarEl.setPointerCapture?.(e.pointerId);
});

minimapDragBarEl?.addEventListener('pointermove', e => {
  if (!minimapMoveDrag || e.pointerId !== minimapMoveDrag.pointerId || !canvasStage) return;
  e.preventDefault();
  e.stopPropagation();
  const dist = Math.hypot(e.clientX - minimapMoveDrag.startX, e.clientY - minimapMoveDrag.startY);
  if (!minimapMoveDrag.dragged && dist < 5) return;
  if (!minimapMoveDrag.dragged) {
    minimapMoveDrag.dragged = true;
    minimapWidgetEl.classList.remove('shifted-down');
    minimapWidgetEl.classList.add('dragging');
  }
  const stageRect = canvasStage.getBoundingClientRect();
  minimapCustomPos = {
    left: e.clientX - stageRect.left - minimapMoveDrag.offsetX,
    top: e.clientY - stageRect.top - minimapMoveDrag.offsetY
  };
  clampMinimapPosition();
});

const stopMinimapMoveDrag = e => {
  if (!minimapMoveDrag) return;
  if (e && e.pointerId !== undefined && e.pointerId !== minimapMoveDrag.pointerId) return;
  const dragInfo = minimapMoveDrag;
  if (e && minimapDragBarEl?.hasPointerCapture?.(e.pointerId)) {
    minimapDragBarEl.releasePointerCapture(e.pointerId);
  }
  minimapMoveDrag = null;
  minimapWidgetEl?.classList.remove('dragging');

  // Double-tap / double-click top Radar bar to toggle compact <-> enlarged size
  if (e && e.type === 'pointerup' && !dragInfo.dragged) {
    const now = performance.now();
    const dt = now - lastMinimapBarTap.time;
    const tapDist = Math.hypot(e.clientX - lastMinimapBarTap.x, e.clientY - lastMinimapBarTap.y);
    if (dt > 0 && dt < 340 && tapDist < 28) {
      lastMinimapBarTap = { time: 0, x: 0, y: 0 };
      toggleMinimapExpanded();
    } else {
      lastMinimapBarTap = { time: now, x: e.clientX, y: e.clientY };
    }
  }
};
minimapDragBarEl?.addEventListener('pointerup', stopMinimapMoveDrag);
minimapDragBarEl?.addEventListener('pointercancel', stopMinimapMoveDrag);

let radarDragging = false;
function jumpCameraFromMinimapEvent(clientX, clientY) {
  if (!state || !minimapCanvasEl) return;
  const { x, y } = renderer.minimapClientToGrid(minimapCanvasEl, clientX, clientY, state.size);
  renderer.cameraTween = null;
  renderer.centerOnTile(x, y);
  syncMovePopupPosition();
}

minimapCanvasEl?.addEventListener('pointerdown', e => {
  e.preventDefault();
  e.stopPropagation();
  radarDragging = true;
  minimapCanvasEl.setPointerCapture?.(e.pointerId);
  jumpCameraFromMinimapEvent(e.clientX, e.clientY);
});

minimapCanvasEl?.addEventListener('pointermove', e => {
  if (!radarDragging) return;
  e.preventDefault();
  e.stopPropagation();
  jumpCameraFromMinimapEvent(e.clientX, e.clientY);
});

const stopRadarDrag = e => {
  if (!radarDragging) return;
  radarDragging = false;
  if (e && minimapCanvasEl?.hasPointerCapture?.(e.pointerId)) {
    minimapCanvasEl.releasePointerCapture(e.pointerId);
  }
};
minimapCanvasEl?.addEventListener('pointerup', stopRadarDrag);
minimapCanvasEl?.addEventListener('pointercancel', stopRadarDrag);

document.getElementById('toggleFogBtn')?.addEventListener('click', e => {
  if (!state) return;
  state.fogOfWar = !state.fogOfWar;
  syncSwitchUI(e.currentTarget, state.fogOfWar);
  selectTile(uiState.selectedTile.x, uiState.selectedTile.y, {
    activateEntity: false,
    openPopover: false
  });
});

document.getElementById('toggleGridBtn')?.addEventListener('click', e => {
  renderer.showGrid = !renderer.showGrid;
  syncSwitchUI(e.currentTarget, renderer.showGrid);
});

const toggleVoicesBtnEl = document.getElementById('toggleVoicesBtn');
if (toggleVoicesBtnEl) {
  syncSwitchUI(toggleVoicesBtnEl, unitAudio.enabled);
  toggleVoicesBtnEl.addEventListener('click', e => {
    const enabled = unitAudio.toggleEnabled();
    syncSwitchUI(e.currentTarget, enabled);
  });
}

const toggleBattleAnimBtnEl = document.getElementById('toggleBattleAnimBtn');
if (toggleBattleAnimBtnEl) {
  syncSwitchUI(toggleBattleAnimBtnEl, battleTheater.enabled);
  toggleBattleAnimBtnEl.addEventListener('click', e => {
    const enabled = battleTheater.toggleEnabled();
    syncSwitchUI(e.currentTarget, enabled);
  });
}

function updateDensityReadoutUI() {
  const slider = document.getElementById('mapDensitySlider');
  const labelEl = document.getElementById('densityLabelText');
  const capEl = document.getElementById('densityCapReadout');
  const dCfg = MAP_DENSITIES[chosenMapDensity] || MAP_DENSITIES.medium;
  const sCfg = MAP_SIZES[chosenMapSize] || MAP_SIZES.medium;
  const capTiles = Math.round(sCfg.size * sCfg.size * dCfg.capRatio);

  if (slider) slider.value = String(dCfg.index);
  if (labelEl) labelEl.textContent = `${dCfg.label} Density`;
  if (capEl) capEl.textContent = `Cap: ${capTiles} non-plains tiles (${sCfg.size}×${sCfg.size})`;
}

document.getElementById('mapDensitySlider')?.addEventListener('input', e => {
  const idx = Math.min(2, Math.max(0, Number(e.target.value) || 0));
  chosenMapDensity = MAP_DENSITY_ORDER[idx] || 'medium';
  updateDensityReadoutUI();
});

function updateProliferationReadoutUI() {
  const wrap = document.getElementById('proliferationSliderWrap');
  const slider = document.getElementById('proliferationSlider');
  const labelEl = document.getElementById('proliferationLabelText');
  const readoutEl = document.getElementById('proliferationReadout');
  const pCfg = PROLIFERATION_RATES[chosenProliferationRate] || PROLIFERATION_RATES.medium;

  if (wrap) wrap.style.display = chosenResourceExhaustion ? '' : 'none';
  if (slider) slider.value = String(pCfg.index);
  if (labelEl) labelEl.textContent = `${pCfg.label} Proliferation`;
  if (readoutEl) {
    readoutEl.textContent = `${Math.round(pCfg.spawnChance * 100)}% sprout · ${pCfg.carryingCapMult.toFixed(2)}× cap`;
  }
}

document.getElementById('proliferationSlider')?.addEventListener('input', e => {
  const idx = Math.min(2, Math.max(0, Number(e.target.value) || 0));
  chosenProliferationRate = PROLIFERATION_RATE_ORDER[idx] || 'medium';
  updateProliferationReadoutUI();
});

function populateSetupModal() {
  const container = document.getElementById('playerFactionCards');
  container.innerHTML = Object.values(FACTIONS)
    .map(
      f => `
      <button type="button" class="faction-card ${f.id === chosenPlayerFaction ? 'selected' : ''}" data-pick-faction="${f.id}">
        <div style="display:flex;align-items:center;gap:9px;margin-bottom:5px;">
          <img src="./assets/sprites/${f.portrait}" alt="${escapeHtml(f.name)}" />
          <div>
            <div style="font-weight:800;font-size:0.9rem;">${escapeHtml(f.name)}</div>
            <div style="font-size:0.71rem;color:var(--text-muted);">${escapeHtml(f.commander)}</div>
          </div>
        </div>
        <div style="font-size:0.73rem;font-weight:700;color:var(--accent-gold-bright);margin-bottom:2px;">
          ⚡ ${escapeHtml(f.powerName)} (7d)
        </div>
        <div style="font-size:0.71rem;color:var(--text-sand);line-height:1.34;">
          ${escapeHtml(f.powerDesc)}
        </div>
      </button>`
    )
    .join('');

  container.querySelectorAll('[data-pick-faction]').forEach(card => {
    card.addEventListener('click', () => {
      chosenPlayerFaction = card.dataset.pickFaction;
      const aiSelect = document.getElementById('aiFactionSelect');
      if (aiSelect.value === chosenPlayerFaction) {
        aiSelect.value = chosenPlayerFaction === 'egyptians' ? 'greeks' : 'egyptians';
      }
      populateSetupModal();
    });
  });

  const sizeContainer = document.getElementById('mapSizeCards');
  if (sizeContainer) {
    sizeContainer.innerHTML = Object.values(MAP_SIZES)
      .map(
        ms => `
        <button type="button" class="faction-card ${ms.id === chosenMapSize ? 'selected' : ''}" data-pick-size="${ms.id}" style="padding:8px 9px;">
          <div style="font-weight:800;font-size:0.8rem;color:var(--text-ivory);">${escapeHtml(ms.label)}</div>
          <div style="font-size:0.68rem;color:var(--text-sand);margin-top:2px;">${escapeHtml(ms.desc)}</div>
        </button>`
      )
      .join('');

    sizeContainer.querySelectorAll('[data-pick-size]').forEach(btn => {
      btn.addEventListener('click', () => {
        chosenMapSize = btn.dataset.pickSize;
        populateSetupModal();
      });
    });
  }

  const diffContainer = document.getElementById('aiDifficultyCards');
  if (diffContainer) {
    diffContainer.innerHTML = AI_DIFFICULTY_ORDER.map(id => AI_DIFFICULTIES[id])
      .map(
        df => `
        <button type="button" class="faction-card ${df.id === chosenAiDifficulty ? 'selected' : ''}" data-pick-diff="${df.id}" style="padding:8px 9px;">
          <div style="font-weight:800;font-size:0.8rem;color:var(--text-ivory);">${escapeHtml(df.label)}</div>
          <div style="font-size:0.68rem;color:var(--text-sand);margin-top:2px;line-height:1.28;">${escapeHtml(df.desc)}</div>
        </button>`
      )
      .join('');

    diffContainer.querySelectorAll('[data-pick-diff]').forEach(btn => {
      btn.addEventListener('click', () => {
        chosenAiDifficulty = btn.dataset.pickDiff;
        populateSetupModal();
      });
    });
  }

  const styleContainer = document.getElementById('aiPlaystyleCards');
  if (styleContainer) {
    styleContainer.innerHTML = AI_PLAYSTYLE_ORDER.map(id => AI_PLAYSTYLES[id])
      .map(
        ps => `
        <button type="button" class="faction-card ${ps.id === chosenAiPlaystyle ? 'selected' : ''}" data-pick-style="${ps.id}" style="padding:8px 9px;">
          <div style="font-weight:800;font-size:0.8rem;color:var(--text-ivory);">${escapeHtml(ps.label)}</div>
          <div style="font-size:0.68rem;color:var(--text-sand);margin-top:2px;line-height:1.28;">${escapeHtml(ps.desc)}</div>
        </button>`
      )
      .join('');

    styleContainer.querySelectorAll('[data-pick-style]').forEach(btn => {
      btn.addEventListener('click', () => {
        chosenAiPlaystyle = btn.dataset.pickStyle;
        populateSetupModal();
      });
    });
  }

  syncSetupExhaustionToggleUI();
  updateDensityReadoutUI();
}

function syncSetupExhaustionToggleUI() {
  const sw = document.getElementById('setupExhaustionSwitch');
  const desc = document.getElementById('setupExhaustionDesc');
  syncSwitchUI(sw, chosenResourceExhaustion);
  if (desc) {
    desc.textContent = chosenResourceExhaustion
      ? 'ON: Tiles hold 10 harvests; untouched nature proliferates every 5–10 days (+3 recovery if harvested).'
      : 'OFF: Classic infinite resource tiles; nature does not exhaust or proliferate.';
  }
  updateProliferationReadoutUI();
}

document.getElementById('setupExhaustionSwitch')?.addEventListener('click', () => {
  chosenResourceExhaustion = !chosenResourceExhaustion;
  syncSetupExhaustionToggleUI();
});

const handleViewportResize = () => {
  if (!state) return;
  renderer.clampCamera();
  updateZoomReadout();
  clampMinimapPosition();
  syncMovePopupPosition();
};

window.addEventListener('resize', handleViewportResize);
if (typeof ResizeObserver !== 'undefined' && canvasStage) {
  new ResizeObserver(handleViewportResize).observe(canvasStage);
}

document.getElementById('newMatchBtn').addEventListener('click', () => {
  closeMenuDrawer();
  if (state && typeof state.resourceExhaustion === 'boolean') {
    chosenResourceExhaustion = state.resourceExhaustion;
  }
  if (state && PROLIFERATION_RATES[state.proliferationRate]) {
    chosenProliferationRate = state.proliferationRate;
  }
  populateSetupModal();
  document.getElementById('setupModal').classList.add('open');
});
document.getElementById('closeSetupBtn').addEventListener('click', () => {
  document.getElementById('setupModal').classList.remove('open');
});
document.getElementById('playAgainBtn').addEventListener('click', () => {
  document.getElementById('victoryModal').classList.remove('open');
  if (state && typeof state.resourceExhaustion === 'boolean') {
    chosenResourceExhaustion = state.resourceExhaustion;
  }
  if (state && PROLIFERATION_RATES[state.proliferationRate]) {
    chosenProliferationRate = state.proliferationRate;
  }
  populateSetupModal();
  document.getElementById('setupModal').classList.add('open');
});
document.getElementById('startMatchBtn').addEventListener('click', () => {
  const aiFaction = document.getElementById('aiFactionSelect').value;
  startNewMatch({
    playerFaction: chosenPlayerFaction,
    aiFaction,
    fogOfWar: true,
    resourceExhaustion: chosenResourceExhaustion,
    proliferationRate: chosenProliferationRate,
    mapSize: chosenMapSize,
    mapDensity: chosenMapDensity,
    aiDifficulty: chosenAiDifficulty,
    aiPlaystyle: chosenAiPlaystyle
  });
});

// ==================== GRAND ACADEMY SKILL TREE MODAL ====================
const academyModalEl = document.getElementById('academyModal');
const academyModalBoxEl = document.getElementById('academyModalBox');
const academyTreeGridEl = document.getElementById('academyTreeGrid');
let academySelectedTechId = 'eco_1';
let academyMobileBranch = 'economy';

function showEventBanner(title, subtitle) {
  const banner = document.getElementById('turnBanner');
  const tEl = document.getElementById('turnBannerTitle');
  const sEl = document.getElementById('turnBannerSub');
  if (!banner || !tEl || !sEl) return;
  tEl.textContent = title;
  sEl.textContent = subtitle || '';
  banner.classList.add('open');
  setTimeout(() => banner.classList.remove('open'), 2600);
}

const ACADEMY_SVG_ICONS = {
  // Economy
  market: '<svg viewBox="0 0 24 24" fill="none" stroke="#fbbf24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l2-5h14l2 5"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8"/><path d="M10 20v-5h4v5"/></svg>',
  tools: '<svg viewBox="0 0 24 24" fill="none" stroke="#fbbf24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4l6 6-3 3-6-6 3-3z"/><path d="M11 7L4 14l2 2 7-7"/><path d="M4 20l4-4"/></svg>',
  forestry: '<svg viewBox="0 0 24 24" fill="none" stroke="#4ade80" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l-5 7h3l-4 6h12l-4-6h3l-5-7z"/><path d="M12 16v5"/></svg>',
  caravan: '<svg viewBox="0 0 24 24" fill="none" stroke="#fbbf24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15V9a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v6H4z"/><circle cx="8" cy="18" r="2.2"/><circle cx="16" cy="18" r="2.2"/></svg>',
  trade: '<svg viewBox="0 0 24 24" fill="none" stroke="#fde047" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l-2.5 6a3 3 0 0 0 5 0L5 7z"/><path d="M19 7l-2.5 6a3 3 0 0 0 5 0L19 7z"/><path d="M8 21h8"/></svg>',
  husbandry: '<svg viewBox="0 0 24 24" fill="none" stroke="#86efac" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 14a3.5 3.5 0 0 1 0-6.5A4 4 0 0 1 14.5 6 3.5 3.5 0 0 1 19 10.5 3.5 3.5 0 0 1 17 16H8a3 3 0 0 1-1-2z"/><path d="M9 16v4M15 16v4"/><circle cx="17.5" cy="10.5" r="0.8" fill="#86efac"/></svg>',
  mining: '<svg viewBox="0 0 24 24" fill="none" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 19l6-12 4 6 3-4 5 10H3z"/><circle cx="12" cy="15.5" r="1.4" fill="#fcd34d" stroke="none"/><circle cx="16" cy="16.5" r="1.2" fill="#fcd34d" stroke="none"/></svg>',
  // Military
  bronze: '<svg viewBox="0 0 24 24" fill="none" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="6,15 10,8 18,8 14,15"/><polygon points="6,15 14,15 16,18 4,18"/><line x1="18" y1="8" x2="16" y2="18"/></svg>',
  archery: '<svg viewBox="0 0 24 24" fill="none" stroke="#f87171" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4c7 2 10 10 8 16"/><line x1="6" y1="4" x2="14" y2="20"/><line x1="4" y1="15" x2="19" y2="6"/><polyline points="15,6 19,6 18,10"/></svg>',
  conscription: '<svg viewBox="0 0 24 24" fill="none" stroke="#fca5a5" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="7" r="2.2"/><circle cx="16" cy="7" r="2.2"/><path d="M4 20v-4a4 4 0 0 1 8 0v4"/><path d="M12 20v-4a4 4 0 0 1 8 0v4"/><line x1="12" y1="3" x2="12" y2="14"/></svg>',
  march: '<svg viewBox="0 0 24 24" fill="none" stroke="#fb923c" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4v9l-2 4h12l2-3-5-2V4H7z"/><path d="M3 10h2M3 14h2"/></svg>',
  fortified_units: '<svg viewBox="0 0 24 24" fill="none" stroke="#f87171" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z"/><path d="M12 7v10M8.5 11h7"/></svg>',
  iron: '<svg viewBox="0 0 24 24" fill="none" stroke="#cbd5e1" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 13h16l-2 4H6l-2-4z"/><path d="M8 17l-1 3h10l-1-3"/><path d="M11 4l6 4-2 2-6-4 2-2z"/><path d="M12 8l-3 5"/></svg>',
  doctrine: '<svg viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v18"/><path d="M6 4h12l-2.5 4.5L18 13H6"/><circle cx="11" cy="8.5" r="1.4" fill="#fcd34d" stroke="none"/></svg>',
  // Science
  cartography: '<svg viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><polygon points="12,6 14,12 12,18 10,12" fill="#38bdf8" fill-opacity="0.3"/></svg>',
  masonry: '<svg viewBox="0 0 24 24" fill="none" stroke="#93c5fd" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="4"/><rect x="3" y="10" width="9" height="4"/><rect x="12" y="10" width="9" height="4"/><rect x="3" y="14" width="18" height="4"/></svg>',
  engineering: '<svg viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.5"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/></svg>',
  ballistics: '<svg viewBox="0 0 24 24" fill="none" stroke="#7dd3fc" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17h16"/><circle cx="8" cy="18" r="2"/><circle cx="16" cy="18" r="2"/><path d="M7 16l8-9"/><circle cx="16" cy="6" r="2.2"/></svg>',
  citadel: '<svg viewBox="0 0 24 24" fill="none" stroke="#93c5fd" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V8h3V5h3v3h4V5h3v3h3v12H4z"/><path d="M10 20v-5h4v5"/></svg>',
  alchemy: '<svg viewBox="0 0 24 24" fill="none" stroke="#c084fc" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6"/><path d="M10 3v5l-5 9a2 2 0 0 0 1.7 3h10.6A2 2 0 0 0 19 17l-5-9V3"/><path d="M7.5 15h9" stroke="#38bdf8"/></svg>',
  siegecraft: '<svg viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 20l6-14 6 14"/><path d="M4 20h16"/><path d="M7 11l11-5"/><rect x="5" y="11" width="3.5" height="4.5" fill="#38bdf8" fill-opacity="0.3"/></svg>'
};

function getAcademyNodeState(acSt, techId) {
  if (acSt.unlocked.includes(techId)) return 'unlocked';
  if (acSt.active && acSt.active.id === techId) return 'researching';
  const node = RESEARCH_TREE[techId];
  const prereqOk = !node.requires || acSt.unlocked.includes(node.requires);
  if (!acSt.destroyed && acSt.standing && !acSt.active && prereqOk) return 'available';
  return 'locked';
}

function openAcademyModal() {
  if (!state || !academyModalEl) return;
  closeMenuDrawer();
  uiState.popRosterOpen = false;
  // Auto-focus currently researching node, or first available node, or keep previous selection
  const acSt = getGrandAcademyStatus(state, 1);
  if (acSt.active && RESEARCH_TREE[acSt.active.id]) {
    academySelectedTechId = acSt.active.id;
    academyMobileBranch = RESEARCH_TREE[acSt.active.id].branch;
  } else if (!RESEARCH_TREE[academySelectedTechId]) {
    academySelectedTechId = 'eco_1';
  }
  renderAcademyModal();
  academyModalEl.classList.add('open');
}

function closeAcademyModal() {
  if (!academyModalEl) return;
  academyModalEl.classList.remove('open');
}

function renderAcademyModal() {
  if (!state || !academyModalEl || !academyTreeGridEl) return;
  const acSt = getGrandAcademyStatus(state, 1);
  const p1 = state.players[1];
  const myTurn = state.activeTeam === 1 && !aiPlaybackRunning && !state.winner;

  academyModalBoxEl?.classList.toggle('is-burned', acSt.destroyed);
  const emblemEl = document.getElementById('academyHeaderEmblem');
  const titleEl = document.getElementById('academyModalTitle');
  const statusEl = document.getElementById('academyStatusBadge');
  const scrollsEl = document.getElementById('academyScrollsSummary');
  const resStripEl = document.getElementById('academyHeaderResources');

  if (emblemEl) emblemEl.textContent = acSt.destroyed ? '🔥' : '🏛️';
  if (titleEl) titleEl.textContent = acSt.destroyed ? 'RUINS OF THE GRAND ACADEMY' : 'GRAND ACADEMY';
  if (statusEl) {
    if (acSt.destroyed) {
      statusEl.textContent = 'Destroyed · Cannot Rebuild';
      statusEl.className = 'academy-status-badge burned';
    } else if (acSt.underConstruction) {
      statusEl.textContent = 'Under Construction (1d)';
      statusEl.className = 'academy-status-badge building';
    } else if (acSt.standing) {
      statusEl.textContent = 'Active';
      statusEl.className = 'academy-status-badge active';
    } else {
      statusEl.textContent = 'Not Built Yet';
      statusEl.className = 'academy-status-badge building';
    }
  }
  if (scrollsEl) {
    if (acSt.destroyed) {
      scrollsEl.textContent = '0 Scrolls · Generation Halted';
    } else if (acSt.underConstruction) {
      scrollsEl.textContent = '1 Scroll upon completion next turn';
    } else if (acSt.standing) {
      const pace =
        acSt.nextCadenceDays <= 3
          ? '3d early pace'
          : acSt.nextCadenceDays <= 5
          ? '5d mid pace'
          : '10d late pace';
      scrollsEl.textContent = `${acSt.scrolls} Scroll${acSt.scrolls === 1 ? '' : 's'} · Next in ${acSt.daysUntilScroll}d (${pace})`;
    } else {
      scrollsEl.textContent = 'Build Grand Academy to earn Scrolls';
    }
  }
  if (resStripEl) {
    resStripEl.innerHTML = `
      <span><img src="./assets/sprites/icon_resource_coin.png" alt="Coin" />${p1.resources.coin}</span>
      <span><img src="./assets/sprites/icon_resource_wood.png" alt="Wood" />${p1.resources.wood}</span>
      <span><img src="./assets/sprites/icon_resource_meat.png" alt="Meat" />${p1.resources.meat}</span>
    `;
  }

  // Active Research Progress Strip & Burned Banner
  const progStrip = document.getElementById('academyProgressStrip');
  const burnedStrip = document.getElementById('academyBurnedStrip');
  if (burnedStrip) burnedStrip.style.display = acSt.destroyed ? '' : 'none';
  if (progStrip) {
    if (!acSt.destroyed && acSt.active && RESEARCH_TREE[acSt.active.id]) {
      const rNode = RESEARCH_TREE[acSt.active.id];
      const totalD = rNode.days || 1;
      const donePct = Math.max(18, Math.min(92, Math.round(((totalD - acSt.active.daysLeft + 0.5) / totalD) * 100)));
      progStrip.style.display = '';
      document.getElementById('academyProgressLabel').textContent =
        `Researching: ${rNode.name} — ${acSt.active.daysLeft} day${acSt.active.daysLeft === 1 ? '' : 's'} left`;
      document.getElementById('academyProgressFill').style.width = `${donePct}%`;
    } else {
      progStrip.style.display = 'none';
    }
  }

  // Mobile Branch Tabs
  document.querySelectorAll('[data-academy-tab]').forEach(tabBtn => {
    const bId = tabBtn.dataset.academyTab;
    const isAct = academyMobileBranch === bId;
    const doneCnt = RESEARCH_BRANCH_NODES[bId].filter(id => acSt.unlocked.includes(id)).length;
    tabBtn.textContent = `${RESEARCH_BRANCHES[bId].name} (${doneCnt}/7)`;
    tabBtn.classList.toggle('active', isAct);
    tabBtn.setAttribute('aria-selected', String(isAct));
  });

  // Render 3 Connected Vertical Columns
  academyTreeGridEl.innerHTML = RESEARCH_BRANCH_ORDER.map(branchId => {
    const branchInfo = RESEARCH_BRANCHES[branchId];
    const nodeIds = RESEARCH_BRANCH_NODES[branchId];
    const doneCnt = nodeIds.filter(id => acSt.unlocked.includes(id)).length;
    const mobileHidden = academyMobileBranch !== branchId ? 'is-mobile-hidden' : '';
    const branchEmoji = branchId === 'economy' ? '🌾' : branchId === 'military' ? '⚔️' : '🔭';

    const nodesHtml = nodeIds
      .map((techId, idx) => {
        const node = RESEARCH_TREE[techId];
        const st = getAcademyNodeState(acSt, techId);
        const isSel = academySelectedTechId === techId;
        const prevUnlocked = idx > 0 && acSt.unlocked.includes(nodeIds[idx - 1]);
        const connHtml =
          idx > 0
            ? `<div class="academy-connector ${prevUnlocked ? `lit-${branchId}` : ''}" aria-hidden="true"></div>`
            : '';

        let statusText = 'Locked';
        let pillHtml = `<span class="academy-node-pill days">${node.days}d</span>`;
        if (st === 'unlocked') {
          statusText = 'Unlocked';
          pillHtml = '<span class="academy-node-pill ok">✓</span>';
        } else if (st === 'researching') {
          statusText = 'Researching';
          pillHtml = `<span class="academy-node-pill busy">${acSt.active.daysLeft}d</span>`;
        } else if (st === 'available') {
          statusText = isSel ? 'Selected' : 'Available';
          pillHtml = `<span class="academy-node-pill days">${node.days}d</span>`;
        }

        const iconSvg = ACADEMY_SVG_ICONS[node.icon] || ACADEMY_SVG_ICONS.cartography;
        return `
          ${connHtml}
          <button type="button" class="academy-node-card state-${st} ${isSel ? 'is-selected' : ''}" data-tech-id="${techId}">
            <span class="academy-node-icon" aria-hidden="true">${iconSvg}</span>
            <span class="academy-node-body">
              <span class="academy-node-top">
                <span class="academy-node-name">${node.tier}. ${escapeHtml(node.name)}</span>
                ${pillHtml}
              </span>
              <span class="academy-node-sub">${statusText}</span>
            </span>
          </button>`;
      })
      .join('');

    return `
      <section class="academy-branch-col branch-${branchId} ${mobileHidden}" aria-label="${escapeHtml(branchInfo.name)} Research Branch">
        <div class="academy-branch-head">
          <span class="academy-branch-title"><span>${branchEmoji}</span>${escapeHtml(branchInfo.name.toUpperCase())}</span>
          <span class="academy-branch-count">${doneCnt}/7</span>
        </div>
        <div class="academy-node-stack">${nodesHtml}</div>
      </section>`;
  }).join('');

  // Bind Node Click Listeners (allows inspecting locked & unlocked nodes alike!)
  academyTreeGridEl.querySelectorAll('[data-tech-id]').forEach(btn => {
    btn.addEventListener('click', () => {
      academySelectedTechId = btn.dataset.techId;
      renderAcademyModal();
    });
  });

  // Render Pinned Bottom Detail & Research Action Bar
  const sel = RESEARCH_TREE[academySelectedTechId] || RESEARCH_TREE.eco_1;
  const selBranch = RESEARCH_BRANCHES[sel.branch];
  const selState = getAcademyNodeState(acSt, sel.id);
  const effCost = getEffectiveCost(state, 1, sel.cost);
  const check = myTurn ? canResearchTech(state, 1, sel.id) : { ok: false, reason: 'Wait for your turn.' };

  document.getElementById('academyDetailTitle').textContent = `${sel.tier}. ${sel.name}`;
  document.getElementById('academyDetailMeta').textContent =
    `${selBranch.name} · Tier ${sel.tier} · ${sel.days} Day${sel.days === 1 ? '' : 's'}`;
  const vTagEl = document.getElementById('academyDetailVisualTag');
  if (vTagEl) {
    if (sel.visualTag) {
      vTagEl.textContent = `✨ ${sel.visualTag}`;
      vTagEl.style.display = '';
    } else {
      vTagEl.style.display = 'none';
    }
  }
  document.getElementById('academyDetailDesc').textContent = sel.desc;

  const costsEl = document.getElementById('academyDetailCosts');
  const resBtn = document.getElementById('academyResearchBtn');

  if (selState === 'unlocked') {
    costsEl.innerHTML = '<span class="academy-cost-pill" style="border-color:rgba(74,222,128,0.55);color:#86efac;">✓ Unlocked &amp; Active</span>';
    resBtn.textContent = 'Researched';
    resBtn.disabled = true;
  } else if (selState === 'researching') {
    costsEl.innerHTML = `<span class="academy-cost-pill" style="border-color:rgba(56,189,248,0.6);color:#7dd3fc;">⏳ ${acSt.active.daysLeft}d Remaining</span>`;
    resBtn.textContent = 'In Progress';
    resBtn.disabled = true;
  } else {
    const pills = [];
    const hasScroll = acSt.scrolls >= 1;
    pills.push(
      `<span class="academy-cost-pill ${!hasScroll && !acSt.destroyed ? 'insufficient' : ''}">📜 1 Scroll</span>`
    );
    if (effCost.meat) {
      pills.push(
        `<span class="academy-cost-pill ${p1.resources.meat < effCost.meat ? 'insufficient' : ''}"><img src="./assets/sprites/icon_resource_meat.png" alt="Meat" />${effCost.meat}</span>`
      );
    }
    if (effCost.wood) {
      pills.push(
        `<span class="academy-cost-pill ${p1.resources.wood < effCost.wood ? 'insufficient' : ''}"><img src="./assets/sprites/icon_resource_wood.png" alt="Wood" />${effCost.wood}</span>`
      );
    }
    if (effCost.coin) {
      pills.push(
        `<span class="academy-cost-pill ${p1.resources.coin < effCost.coin ? 'insufficient' : ''}"><img src="./assets/sprites/icon_resource_coin.png" alt="Coin" />${effCost.coin}</span>`
      );
    }
    costsEl.innerHTML = pills.join('');

    if (check.ok) {
      resBtn.textContent = `Research (${sel.days}d)`;
      resBtn.disabled = false;
    } else {
      resBtn.disabled = true;
      if (acSt.destroyed) resBtn.textContent = 'Academy Destroyed';
      else if (acSt.underConstruction) resBtn.textContent = 'Completes Next Turn';
      else if (sel.requires && !acSt.unlocked.includes(sel.requires)) resBtn.textContent = `Requires Tier ${sel.tier - 1}`;
      else if (acSt.active) resBtn.textContent = 'Research In Progress';
      else if (acSt.scrolls < 1) resBtn.textContent = `Need 1 Scroll (${acSt.daysUntilScroll}d)`;
      else if (!myTurn) resBtn.textContent = 'Wait For Your Turn';
      else resBtn.textContent = 'Insufficient Resources';
    }
  }
}

document.getElementById('academyHudChip')?.addEventListener('click', e => {
  e.stopPropagation();
  if (!state) return;
  const acSt = getGrandAcademyStatus(state, 1);
  const isLocked = !acSt.standing && !acSt.underConstruction && !acSt.destroyed;
  if (isLocked) {
    if (state.winner) return;
    const nextOpen = !uiState.scrollsHintOpen;
    uiState.scrollsHintOpen = nextOpen;
    if (nextOpen) {
      closeMenuDrawer();
      uiState.popRosterOpen = false;
      uiState.popoverOpen = false;
      uiState.confirmingSacrificeUnitId = null;
      uiState.confirmingDemolishBuildingId = null;
    }
    refreshHud();
    return;
  }
  uiState.scrollsHintOpen = false;
  syncScrollsHintPosition();
  openAcademyModal();
});
document.getElementById('closeAcademyModalBtn')?.addEventListener('click', () => {
  closeAcademyModal();
});
academyModalEl?.addEventListener('click', e => {
  if (e.target === academyModalEl) closeAcademyModal();
});
document.querySelectorAll('[data-academy-tab]').forEach(btn => {
  btn.addEventListener('click', () => {
    academyMobileBranch = btn.dataset.academyTab;
    renderAcademyModal();
  });
});
document.getElementById('academyResearchBtn')?.addEventListener('click', () => {
  if (!state || state.activeTeam !== 1 || aiPlaybackRunning || state.winner) return;
  const res = startResearch(state, 1, academySelectedTechId);
  if (res.ok) {
    const acB = state.buildings.find(b => b.team === 1 && b.type === 'grand_academy');
    if (acB) {
      vfx.spawnBurst(acB.x, acB.y, 'sparks');
      vfx.addFloatingText(acB.x, Math.max(0, acB.y - 0.3), `📜 ${res.node.name} (${res.daysLeft}d)`, '#38bdf8', 1.05);
    }
    addLog(`📜 Started researching ${res.node.name} at the Grand Academy (completes in ${res.daysLeft} day${res.daysLeft === 1 ? '' : 's'}).`);
    renderAcademyModal();
    refreshHud();
  } else if (res.reason) {
    addLog(res.reason);
  }
});

// Animation Loop & Non-Blocking Bootstrap
let lastTs = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(60, Math.max(0, now - lastTs));
  lastTs = now;
  try {
    vfx.update(dt);
    if (renderer.updateCameraTween(now)) {
      updateZoomReadout();
      syncMovePopupPosition();
    }
    if (state) {
      renderer.render(state, uiState);
      if (showRadar && minimapCanvasEl) {
        renderer.renderMinimap(minimapCanvasEl, state);
      }
    }
  } catch (err) {
    console.error('Render frame error:', err);
  }
}

syncMinimapVisibility();
populateSetupModal();
startNewMatch({
  playerFaction: 'egyptians',
  aiFaction: 'greeks',
  fogOfWar: true,
  resourceExhaustion: true,
  mapSize: 'medium',
  mapDensity: 'medium',
  aiDifficulty: 'skirmish',
  aiPlaystyle: 'balanced'
});
requestAnimationFrame(loop);
renderer.loadAllAssets('./assets/sprites');
