import { createCadController } from './cad-engine.js';

const canvas = document.getElementById('cad-canvas');
const stageEl = document.getElementById('canvas-stage');
const promptTextEl = document.getElementById('prompt-text');
const statusToolEl = document.getElementById('status-tool');
const statusSnapEl = document.getElementById('status-snap');
const statusSelEl = document.getElementById('status-selection');
const cursorCoordsEl = document.getElementById('cursor-coords');
const zoomReadoutEl = document.getElementById('zoom-readout');
const pathfinderEl = document.getElementById('pathfinder-list');
const entityCountEl = document.getElementById('entity-count');
const propertiesEl = document.getElementById('properties-pane');

const hudEl = document.getElementById('dynamic-input-hud');
const hudLabel1 = document.getElementById('hud-label-1');
const hudInput1 = document.getElementById('hud-input-1');
const hudUnit1 = document.getElementById('hud-unit-1');
const hudField2 = document.getElementById('hud-field-2');
const hudLabel2 = document.getElementById('hud-label-2');
const hudInput2 = document.getElementById('hud-input-2');
const hudUnit2 = document.getElementById('hud-unit-2');

const labelPopover = document.getElementById('label-popover');
const labelTextInput = document.getElementById('label-text-input');
const toolSubbar = document.getElementById('tool-subbar');
const toolSubbarText = document.getElementById('tool-subbar-text');
const subbarCopyWrap = document.getElementById('subbar-copy-wrap');
const subbarCopyMode = document.getElementById('subbar-copy-mode');
const subbarFinishBtn = document.getElementById('subbar-finish-btn');
const constructionBtn = document.getElementById('btn-toggle-construction');

const cad = createCadController({
  canvas,
  stageEl,
  touchHitScale: 1,
  onPrompt: (msg) => {
    promptTextEl.textContent = msg;
  },
  onToolChange: (toolName) => {
    document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tool === toolName);
    });
  },
  onShowHUD: (screenPt, mode) => {
    hudEl.classList.remove('hidden');
    const stageRect = stageEl.getBoundingClientRect();
    const left = Math.min(stageRect.width - 260, Math.max(12, screenPt.x + 18));
    const top = Math.min(stageRect.height - 54, Math.max(12, screenPt.y + 18));
    hudEl.style.left = `${left}px`;
    hudEl.style.top = `${top}px`;

    if (mode === 'polar') {
      hudLabel1.textContent = 'L';
      hudUnit1.textContent = 'mm';
      hudField2.classList.remove('hidden');
      hudLabel2.textContent = '∠';
      hudUnit2.textContent = '°';
    } else if (mode === 'rect') {
      hudLabel1.textContent = 'W';
      hudUnit1.textContent = 'mm';
      hudField2.classList.remove('hidden');
      hudLabel2.textContent = 'H';
      hudUnit2.textContent = 'mm';
    } else if (mode === 'radius') {
      hudLabel1.textContent = 'R';
      hudUnit1.textContent = 'mm';
      hudField2.classList.add('hidden');
    } else if (mode === 'angle') {
      hudLabel1.textContent = '∠';
      hudUnit1.textContent = '°';
      hudField2.classList.add('hidden');
    }
  },
  onHideHUD: () => {
    hudEl.classList.add('hidden');
    hudInput1.value = '';
    hudInput2.value = '';
  },
  onUpdateHUD: (v1, v2 = null) => {
    if (document.activeElement !== hudInput1) hudInput1.value = v1;
    if (v2 !== null && document.activeElement !== hudInput2) hudInput2.value = v2;
  },
  isHUDVisible: () => !hudEl.classList.contains('hidden'),
  readHUDValues: () => [hudInput1.value, hudInput2.value],
  onOpenLabelPopover: (sx, sy) => {
    const stageRect = stageEl.getBoundingClientRect();
    labelPopover.classList.remove('hidden');
    labelPopover.style.left = `${Math.min(stageRect.width - 235, Math.max(10, sx + 10))}px`;
    labelPopover.style.top = `${Math.min(stageRect.height - 130, Math.max(10, sy + 10))}px`;
    labelTextInput.focus();
  },
  onHideLabelPopover: () => {
    labelPopover.classList.add('hidden');
    labelTextInput.value = '';
  },
  onUpdateSubbar: (st) => {
    subbarCopyWrap.classList.add('hidden');
    subbarFinishBtn.classList.add('hidden');

    if (st.tool === 'move' || st.tool === 'mirror' || st.tool === 'rotate') {
      toolSubbar.classList.remove('hidden');
      subbarCopyWrap.classList.remove('hidden');
      if (st.tool === 'mirror') {
        toolSubbarText.textContent = st.selectedIds.size
          ? `Mirroring ${st.selectedIds.size} item(s): click mirror line`
          : 'Select entities first, then click mirror line';
      } else if (st.tool === 'move') {
        toolSubbarText.textContent = st.selectedIds.size
          ? `Moving ${st.selectedIds.size} item(s): click base point`
          : 'Click an entity to select, or select multiple with Select tool';
      } else {
        toolSubbarText.textContent = st.selectedIds.size
          ? `Rotating ${st.selectedIds.size} item(s): click pivot point`
          : 'Select entities first, then click pivot';
      }
    } else if (st.tool === 'line' && st.draft?.points?.length >= 2) {
      toolSubbar.classList.remove('hidden');
      toolSubbarText.textContent = 'Line chain active (Esc / Right-click to finish)';
      subbarFinishBtn.classList.remove('hidden');
    } else {
      toolSubbar.classList.add('hidden');
    }
  },
  isCopyChecked: () => subbarCopyMode.checked,
  setCopyChecked: (v) => {
    subbarCopyMode.checked = v;
  },
  onStateChange: (st) => {
    cad.renderPathFinderInto(pathfinderEl, entityCountEl);
    cad.renderPropertiesInto(propertiesEl);
    statusToolEl.textContent = `Tool: ${st.tool}`;
    statusSnapEl.textContent = `Snap: ${st.snapResult?.kind || 'None'}`;
    statusSelEl.textContent = `Selected: ${st.selectedIds.size}`;
    cursorCoordsEl.textContent = `X: ${st.lastWorldPt.x.toFixed(1)} mm · Y: ${st.lastWorldPt.y.toFixed(1)} mm`;
    zoomReadoutEl.textContent = `${Math.round((st.view.zoom / 3.4) * 100)}%`;
    constructionBtn.classList.toggle('active', st.constructionMode);
  }
});

// Canvas pointer/mouse events
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (cad.state.draft) cad.cancelDraft();
});

canvas.addEventListener('mousedown', (e) => {
  const rect = canvas.getBoundingClientRect();
  cad.handlePointerDown(e.clientX - rect.left, e.clientY - rect.top, {
    shiftKey: e.shiftKey,
    button: e.button,
    isTouch: false
  });
});

canvas.addEventListener('mousemove', (e) => {
  const rect = canvas.getBoundingClientRect();
  cad.handlePointerMove(e.clientX - rect.left, e.clientY - rect.top, false);
});

window.addEventListener('mouseup', () => cad.handlePointerUp());

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    cad.zoomAtScreenPoint(e.clientX - rect.left, e.clientY - rect.top, e.deltaY < 0 ? 1.12 : 1 / 1.12);
  },
  { passive: false }
);

// Keyboard shortcuts & Dynamic Input typing
window.addEventListener('keydown', (e) => {
  const activeTag = document.activeElement?.tagName;
  const inHUD = document.activeElement === hudInput1 || document.activeElement === hudInput2;

  if (inHUD) {
    if (e.key === 'Enter') {
      e.preventDefault();
      cad.commitHUDInput();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      if (document.activeElement === hudInput1 && !hudField2.classList.contains('hidden')) {
        hudInput2.focus();
        hudInput2.select();
      } else {
        hudInput1.focus();
        hudInput1.select();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cad.cancelDraft();
    }
    return;
  }

  if (activeTag === 'INPUT' || activeTag === 'SELECT' || activeTag === 'TEXTAREA') {
    if (e.key === 'Escape') labelPopover.classList.add('hidden');
    return;
  }

  if (e.code === 'Space') {
    e.preventDefault();
    cad.state.spaceDown = true;
    canvas.style.cursor = 'grab';
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    cad.undo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    cad.redo();
    return;
  }

  if (!hudEl.classList.contains('hidden') && (/^[0-9.\-]$/.test(e.key) || e.key === 'Tab')) {
    e.preventDefault();
    hudInput1.focus();
    if (e.key === 'Tab') hudInput1.select();
    else hudInput1.value = e.key;
    return;
  }

  if (e.key === 'Escape') {
    if (cad.state.draft) cad.cancelDraft();
    else cad.setTool('select');
    return;
  }

  if (e.key === 'Delete' || e.key === 'Backspace') {
    cad.deleteSelected();
    return;
  }

  const keyMap = {
    s: 'select',
    l: 'line',
    r: 'rect2p',
    c: 'circle',
    a: 'arc3p',
    p: 'point',
    t: 'trim',
    e: 'extend',
    o: 'offset',
    f: 'fillet',
    m: 'mirror',
    v: 'move',
    d: 'dimension',
    x: 'label'
  };
  const k = e.key.toLowerCase();
  if (keyMap[k]) cad.setTool(keyMap[k]);
  else if (k === 'q') cad.toggleConstructionMode();
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    cad.state.spaceDown = false;
    canvas.style.cursor = cad.state.tool === 'pan' ? 'grab' : cad.state.tool === 'select' ? 'default' : 'crosshair';
  }
});

// Ribbon & Toolbar Wiring
document.querySelectorAll('.ribbon-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.ribbon-tab').forEach((t) => t.classList.remove('active'));
    document.querySelectorAll('.ribbon-panel').forEach((p) => p.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(`ribbon-${tab.dataset.tab}`).classList.add('active');
  });
});

document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
  btn.addEventListener('click', () => cad.setTool(btn.dataset.tool));
});

constructionBtn.addEventListener('click', () => cad.toggleConstructionMode());
document.getElementById('active-line-style').addEventListener('change', (e) => {
  cad.state.lineStyle = e.target.value;
});
document.getElementById('param-fillet-radius').addEventListener('change', (e) => {
  cad.state.params.filletRadius = Math.max(0.5, parseFloat(e.target.value) || 10);
});
document.getElementById('param-offset-dist').addEventListener('change', (e) => {
  cad.state.params.offsetDist = Math.max(0.5, parseFloat(e.target.value) || 15);
});
document.getElementById('param-poly-sides').addEventListener('change', (e) => {
  cad.state.params.polySides = Math.max(3, Math.min(12, parseInt(e.target.value, 10) || 6));
});

[
  ['snap-endpoint', 'endpoint'],
  ['snap-midpoint', 'midpoint'],
  ['snap-center', 'center'],
  ['snap-intersection', 'intersection'],
  ['snap-ortho', 'ortho'],
  ['snap-grid', 'grid']
].forEach(([id, key]) => {
  document.getElementById(id).addEventListener('change', (e) => {
    cad.state.snapConfig[key] = e.target.checked;
  });
});

document.getElementById('grid-spacing').addEventListener('change', (e) => {
  const v = parseInt(e.target.value, 10) || 10;
  cad.state.snapConfig.gridSpacing = v;
  cad.state.viewOptions.gridSpacing = v;
  cad.requestRender();
});
document.getElementById('angle-snap-step').addEventListener('change', (e) => {
  cad.state.angleSnapStep = parseInt(e.target.value, 10) || 0;
});

[
  ['view-show-grid', 'showGrid'],
  ['view-show-sheet', 'showSheet'],
  ['view-show-dims', 'showDims'],
  ['view-show-origin', 'showOrigin']
].forEach(([id, key]) => {
  document.getElementById(id).addEventListener('change', (e) => {
    cad.state.viewOptions[key] = e.target.checked;
    cad.requestRender();
  });
});

document.getElementById('btn-zoom-in').addEventListener('click', () => {
  const rect = stageEl.getBoundingClientRect();
  cad.zoomAtScreenPoint(rect.width / 2, rect.height / 2, 1.2);
});
document.getElementById('btn-zoom-out').addEventListener('click', () => {
  const rect = stageEl.getBoundingClientRect();
  cad.zoomAtScreenPoint(rect.width / 2, rect.height / 2, 1 / 1.2);
});
document.getElementById('btn-zoom-fit').addEventListener('click', () => cad.fitSheetToView());

document.getElementById('btn-undo').addEventListener('click', () => cad.undo());
document.getElementById('btn-redo').addEventListener('click', () => cad.redo());
document.getElementById('btn-delete-selected').addEventListener('click', () => cad.deleteSelected());
document.getElementById('btn-clear-sheet').addEventListener('click', () => cad.clearAll());
document.getElementById('btn-new').addEventListener('click', () => cad.clearAll());
document.getElementById('btn-toggle-theme').addEventListener('click', () => cad.toggleTheme());

document.getElementById('btn-save-json').addEventListener('click', () => cad.exportJSON());
const fileOpenInput = document.getElementById('file-open-input');
document.getElementById('btn-load-json').addEventListener('click', () => fileOpenInput.click());
fileOpenInput.addEventListener('change', (e) => {
  cad.importJSONFile(e.target.files?.[0]);
  e.target.value = '';
});
document.getElementById('btn-export-svg').addEventListener('click', () => cad.exportSVG());
document.getElementById('btn-export-png').addEventListener('click', () => cad.exportPNG());

document.querySelectorAll('.q-lbl').forEach((btn) => {
  btn.addEventListener('click', () => {
    labelTextInput.value = btn.textContent;
    labelTextInput.focus();
  });
});
document.getElementById('btn-confirm-label').addEventListener('click', () => cad.confirmLabel(labelTextInput.value));
document.getElementById('btn-cancel-label').addEventListener('click', () => cad.cancelDraft());
labelTextInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') cad.confirmLabel(labelTextInput.value);
  else if (e.key === 'Escape') cad.cancelDraft();
});
subbarFinishBtn.addEventListener('click', () => cad.cancelDraft());

// Boot
cad.loadFromStorage();
window.addEventListener('resize', () => cad.resizeCanvas());
cad.resizeCanvas();
cad.fitSheetToView();
cad.refreshUI();
