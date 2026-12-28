import { createCadController } from './cad-engine.js';

const canvas = document.getElementById('m-canvas');
const stageEl = document.getElementById('m-stage');
const toolTitleEl = document.getElementById('m-active-tool-title');
const snapBadgeEl = document.getElementById('m-snap-badge');
const promptEl = document.getElementById('m-prompt');
const coordsEl = document.getElementById('m-coords');
const zoomEl = document.getElementById('m-zoom');
const selEl = document.getElementById('m-sel');

const subbarEl = document.getElementById('m-subbar');
const subbarTextEl = document.getElementById('m-subbar-text');
const copyWrapEl = document.getElementById('m-copy-wrap');
const copyModeEl = document.getElementById('m-copy-mode');
const finishBtnEl = document.getElementById('m-btn-finish');

const hudEl = document.getElementById('m-hud');
const hudL1 = document.getElementById('m-hud-l1');
const hudI1 = document.getElementById('m-hud-i1');
const hudU1 = document.getElementById('m-hud-u1');
const hudF2 = document.getElementById('m-hud-f2');
const hudL2 = document.getElementById('m-hud-l2');
const hudI2 = document.getElementById('m-hud-i2');
const hudU2 = document.getElementById('m-hud-u2');

const labelPopover = document.getElementById('m-label-popover');
const labelInput = document.getElementById('m-label-input');

const drawerEl = document.getElementById('m-drawer');
const allToolsBtn = document.getElementById('m-btn-all-tools');
const pathfinderEl = document.getElementById('m-pathfinder');
const propertiesEl = document.getElementById('m-properties');
const entityCountEl = document.getElementById('m-entity-count');
const constructionChk = document.getElementById('m-construction-toggle');
const menuModal = document.getElementById('m-menu-modal');

const cad = createCadController({
  canvas,
  stageEl,
  touchHitScale: 2.1,
  onPrompt: (msg) => {
    promptEl.textContent = msg;
  },
  onToolChange: (toolName) => {
    toolTitleEl.textContent = toolName;
    document.querySelectorAll('[data-tool]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tool === toolName);
    });
  },
  onShowHUD: (_pt, mode) => {
    hudEl.classList.remove('hidden');
    if (mode === 'polar') {
      hudL1.textContent = 'L';
      hudU1.textContent = 'mm';
      hudF2.classList.remove('hidden');
      hudL2.textContent = '∠';
      hudU2.textContent = '°';
    } else if (mode === 'rect') {
      hudL1.textContent = 'W';
      hudU1.textContent = 'mm';
      hudF2.classList.remove('hidden');
      hudL2.textContent = 'H';
      hudU2.textContent = 'mm';
    } else if (mode === 'radius') {
      hudL1.textContent = 'R';
      hudU1.textContent = 'mm';
      hudF2.classList.add('hidden');
    } else if (mode === 'angle') {
      hudL1.textContent = '∠';
      hudU1.textContent = '°';
      hudF2.classList.add('hidden');
    }
  },
  onHideHUD: () => {
    hudEl.classList.add('hidden');
    hudI1.value = '';
    hudI2.value = '';
  },
  onUpdateHUD: (v1, v2 = null) => {
    if (document.activeElement !== hudI1) hudI1.value = v1;
    if (v2 !== null && document.activeElement !== hudI2) hudI2.value = v2;
  },
  isHUDVisible: () => !hudEl.classList.contains('hidden'),
  readHUDValues: () => [hudI1.value, hudI2.value],
  onOpenLabelPopover: () => {
    labelPopover.classList.remove('hidden');
    labelInput.focus();
  },
  onHideLabelPopover: () => {
    labelPopover.classList.add('hidden');
    labelInput.value = '';
  },
  onUpdateSubbar: (st) => {
    copyWrapEl.classList.add('hidden');
    finishBtnEl.classList.add('hidden');

    if (st.tool === 'move' || st.tool === 'mirror' || st.tool === 'rotate') {
      subbarEl.classList.remove('hidden');
      copyWrapEl.classList.remove('hidden');
      subbarTextEl.textContent = `${st.tool} (${st.selectedIds.size} sel)`;
    } else if (st.tool === 'line' && st.draft?.points?.length >= 1) {
      subbarEl.classList.remove('hidden');
      subbarTextEl.textContent = `${st.draft.points.length} pt(s)`;
      if (st.draft.points.length >= 2) finishBtnEl.classList.remove('hidden');
    } else if (st.draft) {
      subbarEl.classList.remove('hidden');
      subbarTextEl.textContent = `${st.tool} active`;
    } else {
      subbarEl.classList.add('hidden');
    }
  },
  isCopyChecked: () => copyModeEl.checked,
  setCopyChecked: (v) => {
    copyModeEl.checked = v;
  },
  onStateChange: (st) => {
    cad.renderPathFinderInto(pathfinderEl, entityCountEl);
    cad.renderPropertiesInto(propertiesEl);
    snapBadgeEl.textContent = `Snap: ${st.snapResult?.kind || 'None'}`;
    coordsEl.textContent = `X: ${st.lastWorldPt.x.toFixed(1)} · Y: ${st.lastWorldPt.y.toFixed(1)} mm`;
    zoomEl.textContent = `${Math.round((st.view.zoom / 3.4) * 100)}%`;
    selEl.textContent = `Sel: ${st.selectedIds.size}`;
    constructionChk.checked = st.constructionMode;
  }
});

// Unified Pointer + Multi-Touch Pinch/Pan Engine
const activePointers = new Map();
let pinchState = null;

function getTwoPointers() {
  const pts = Array.from(activePointers.values());
  return pts.length >= 2 ? [pts[0], pts[1]] : null;
}

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
  const rect = canvas.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top;
  activePointers.set(e.pointerId, { x: sx, y: sy, type: e.pointerType });

  if (activePointers.size === 2) {
    // Switch seamlessly to 2-finger pinch zoom + pan
    cad.state.dragState = null;
    const [a, b] = getTwoPointers();
    pinchState = {
      dist: Math.max(10, Math.hypot(b.x - a.x, b.y - a.y)),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2
    };
    return;
  }

  if (activePointers.size === 1) {
    cad.handlePointerDown(sx, sy, {
      shiftKey: e.shiftKey,
      button: e.button || 0,
      isTouch: e.pointerType === 'touch'
    });
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!activePointers.has(e.pointerId) && e.pointerType === 'touch') return;
  const rect = canvas.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top;
  if (activePointers.has(e.pointerId)) {
    activePointers.set(e.pointerId, { x: sx, y: sy, type: e.pointerType });
  }

  if (activePointers.size >= 2 && pinchState) {
    const [a, b] = getTwoPointers();
    const newDist = Math.max(10, Math.hypot(b.x - a.x, b.y - a.y));
    const newMidX = (a.x + b.x) / 2;
    const newMidY = (a.y + b.y) / 2;

    // 2-finger pan
    cad.state.view.offsetX += newMidX - pinchState.midX;
    cad.state.view.offsetY += newMidY - pinchState.midY;

    // Pinch zoom around new midpoint
    const factor = newDist / pinchState.dist;
    cad.zoomAtScreenPoint(newMidX, newMidY, factor);

    pinchState = { dist: newDist, midX: newMidX, midY: newMidY };
    return;
  }

  cad.handlePointerMove(sx, sy, e.pointerType === 'touch');
});

function releasePointer(e) {
  activePointers.delete(e.pointerId);
  if (activePointers.size < 2) pinchState = null;
  if (activePointers.size === 0) cad.handlePointerUp();
}

canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', releasePointer);

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    cad.zoomAtScreenPoint(e.clientX - rect.left, e.clientY - rect.top, e.deltaY < 0 ? 1.12 : 1 / 1.12);
  },
  { passive: false }
);

// Topbar & Subbar Actions
document.getElementById('m-btn-undo').addEventListener('click', () => cad.undo());
document.getElementById('m-btn-redo').addEventListener('click', () => cad.redo());
document.getElementById('m-btn-fit').addEventListener('click', () => cad.fitSheetToView());
document.getElementById('m-btn-theme').addEventListener('click', () => cad.toggleTheme());
finishBtnEl.addEventListener('click', () => cad.cancelDraft());
document.getElementById('m-btn-cancel-draft').addEventListener('click', () => cad.cancelDraft());

// Mobile HUD Apply
document.getElementById('m-hud-apply').addEventListener('click', () => cad.commitHUDInput());
[hudI1, hudI2].forEach((inp) => {
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      cad.commitHUDInput();
    }
  });
});

// Label Modal
document.querySelectorAll('.m-qlbl').forEach((btn) => {
  btn.addEventListener('click', () => {
    labelInput.value = btn.textContent;
    labelInput.focus();
  });
});
document.getElementById('m-btn-confirm-label').addEventListener('click', () => cad.confirmLabel(labelInput.value));
document.getElementById('m-btn-cancel-label').addEventListener('click', () => cad.cancelDraft());

// Tool Buttons & Drawer Tabs
function toggleDrawer(forceState = null) {
  const open = forceState !== null ? forceState : drawerEl.classList.contains('hidden');
  drawerEl.classList.toggle('hidden', !open);
  allToolsBtn.textContent = open ? 'Close ▼' : 'Tools ▲';
  setTimeout(() => cad.resizeCanvas(), 30);
}

allToolsBtn.addEventListener('click', () => toggleDrawer());
document.getElementById('m-btn-close-drawer').addEventListener('click', () => toggleDrawer(false));

document.querySelectorAll('.m-dtab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.m-dtab').forEach((t) => t.classList.remove('active'));
    document.querySelectorAll('.m-drawer-body').forEach((b) => b.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(`dpanel-${tab.dataset.dtab}`).classList.add('active');
  });
});

document.querySelectorAll('[data-tool]').forEach((btn) => {
  btn.addEventListener('click', () => {
    cad.setTool(btn.dataset.tool);
    if (btn.classList.contains('m-grid-btn')) toggleDrawer(false);
  });
});

// Parameters & Settings
document.getElementById('m-line-style').addEventListener('change', (e) => {
  cad.state.lineStyle = e.target.value;
});
document.getElementById('m-poly-sides').addEventListener('change', (e) => {
  cad.state.params.polySides = Math.max(3, Math.min(12, parseInt(e.target.value, 10) || 6));
});
constructionChk.addEventListener('change', () => cad.toggleConstructionMode());

document.getElementById('m-fillet-radius').addEventListener('change', (e) => {
  cad.state.params.filletRadius = Math.max(0.5, parseFloat(e.target.value) || 10);
});
document.getElementById('m-offset-dist').addEventListener('change', (e) => {
  cad.state.params.offsetDist = Math.max(0.5, parseFloat(e.target.value) || 15);
});
document.getElementById('m-btn-delete-sel').addEventListener('click', () => cad.deleteSelected());
document.getElementById('m-btn-clear-all').addEventListener('click', () => cad.clearAll());

[
  ['m-snap-endpoint', 'endpoint'],
  ['m-snap-midpoint', 'midpoint'],
  ['m-snap-center', 'center'],
  ['m-snap-intersection', 'intersection'],
  ['m-snap-ortho', 'ortho'],
  ['m-snap-grid', 'grid']
].forEach(([id, key]) => {
  document.getElementById(id).addEventListener('change', (e) => {
    cad.state.snapConfig[key] = e.target.checked;
  });
});

[
  ['m-view-grid', 'showGrid'],
  ['m-view-sheet', 'showSheet'],
  ['m-view-dims', 'showDims'],
  ['m-view-origin', 'showOrigin']
].forEach(([id, key]) => {
  document.getElementById(id).addEventListener('change', (e) => {
    cad.state.viewOptions[key] = e.target.checked;
    cad.requestRender();
  });
});

document.getElementById('m-grid-spacing').addEventListener('change', (e) => {
  const v = parseInt(e.target.value, 10) || 10;
  cad.state.snapConfig.gridSpacing = v;
  cad.state.viewOptions.gridSpacing = v;
  cad.requestRender();
});
document.getElementById('m-angle-step').addEventListener('change', (e) => {
  cad.state.angleSnapStep = parseInt(e.target.value, 10) || 0;
});

document.getElementById('m-btn-zoom-in').addEventListener('click', () => {
  const rect = stageEl.getBoundingClientRect();
  cad.zoomAtScreenPoint(rect.width / 2, rect.height / 2, 1.25);
});
document.getElementById('m-btn-zoom-out').addEventListener('click', () => {
  const rect = stageEl.getBoundingClientRect();
  cad.zoomAtScreenPoint(rect.width / 2, rect.height / 2, 1 / 1.25);
});
document.getElementById('m-btn-zoom-fit').addEventListener('click', () => cad.fitSheetToView());

// Menu Modal
document.getElementById('m-btn-menu').addEventListener('click', () => menuModal.classList.remove('hidden'));
document.getElementById('m-btn-close-menu').addEventListener('click', () => menuModal.classList.add('hidden'));
menuModal.addEventListener('click', (e) => {
  if (e.target === menuModal) menuModal.classList.add('hidden');
});
document.getElementById('m-menu-new').addEventListener('click', () => {
  cad.clearAll();
  menuModal.classList.add('hidden');
});
document.getElementById('m-menu-save').addEventListener('click', () => {
  cad.exportJSON();
  menuModal.classList.add('hidden');
});
const mFileInput = document.getElementById('m-file-input');
document.getElementById('m-menu-open').addEventListener('click', () => mFileInput.click());
mFileInput.addEventListener('change', (e) => {
  cad.importJSONFile(e.target.files?.[0]);
  e.target.value = '';
  menuModal.classList.add('hidden');
});
document.getElementById('m-menu-png').addEventListener('click', () => {
  cad.exportPNG();
  menuModal.classList.add('hidden');
});
document.getElementById('m-menu-svg').addEventListener('click', () => {
  cad.exportSVG();
  menuModal.classList.add('hidden');
});
document.getElementById('m-menu-theme').addEventListener('click', () => {
  cad.toggleTheme();
  menuModal.classList.add('hidden');
});

// Boot
cad.loadFromStorage();
window.addEventListener('resize', () => cad.resizeCanvas());
cad.resizeCanvas();
cad.fitSheetToView();
cad.refreshUI();
