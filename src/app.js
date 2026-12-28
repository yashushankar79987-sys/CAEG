import {
  arcFrom3Points,
  circleFrom3Points,
  computeChamfer,
  computeFillet,
  degToRad,
  dist,
  extendLineAtPoint,
  findBestSnap,
  genId,
  hitTestEntity,
  lineLineIntersection,
  mirrorEntity,
  offsetEntity,
  radToDeg,
  rotateEntity,
  translateEntity,
  trimEntityAtPoint
} from './geometry.js';
import { exportEntitiesToSVG, renderCanvas, screenToWorld, SHEET_HEIGHT, SHEET_WIDTH } from './renderer.js';

const STORAGE_KEY = 'solid_edge_drafting_state_v1';

const TOOL_PROMPTS = {
  select: 'Select: Click entity to select, Shift+Click to multi-select, drag line endpoints or entities.',
  line: 'Line: Click start point, move cursor or type Length [Tab] Angle [Enter]. Right-click / Esc finishes chain.',
  rect2p: 'Rectangle 2-Point: Click first corner, then opposite corner (or type Width [Tab] Height [Enter]).',
  rectcenter: 'Rectangle by Center: Click center, then corner (or type Width [Tab] Height [Enter]).',
  circle: 'Circle: Click center, then edge point (or type Radius [Enter]).',
  circle3p: 'Circle 3-Point: Click 3 points on the circumference.',
  arc3p: 'Arc 3-Point: Click start point, mid point on arc, then end point.',
  polygon: 'Polygon: Click center, then vertex (or type Circumradius [Enter]). Adjust Sides in Ribbon.',
  point: 'Point: Click anywhere to place a reference point.',
  xyline: 'XY Line: Click on the sheet to place a standard horizontal XY reference line with X, Y, VP, HP labels.',
  trim: 'Trim: Click the segment of a line, circle, or arc you want to trim at its intersections.',
  extend: 'Extend: Click near the end of a line to extend it to the nearest boundary.',
  offset: 'Offset: Click a line, circle, or arc, then click which side to place the parallel copy.',
  fillet: 'Fillet: Click first line, then second line to round the corner.',
  chamfer: 'Chamfer: Click first line, then second line to bevel the corner.',
  mirror: 'Mirror: Select entities first, then click a line to mirror across.',
  move: 'Move / Copy: Select entities, click base point, then destination point.',
  rotate: 'Rotate: Select entities, click pivot point, then click/type rotation angle (°).',
  dimension: 'Smart Dimension: Click a line (then space for Linear Dim, or a 2nd line for Angle Dim) or click a Circle/Arc.',
  label: 'Text / Label: Click where to place a label (e.g. X, Y, VP, HP, a\', a).',
  pan: 'Pan: Drag the sheet to move view. Scroll wheel zooms around cursor.'
};

const state = {
  entities: [],
  history: [],
  redoStack: [],
  selectedIds: new Set(),
  hoverId: null,
  tool: 'select',
  lineStyle: 'visible',
  constructionMode: false,
  isBlueprint: false,
  view: { zoom: 3.4, offsetX: 80, offsetY: 740 },
  viewOptions: {
    showGrid: true,
    showSheet: true,
    showDims: true,
    showOrigin: true,
    gridSpacing: 10
  },
  snapConfig: {
    endpoint: true,
    midpoint: true,
    center: true,
    intersection: true,
    ortho: true,
    grid: false,
    gridSpacing: 10
  },
  angleSnapStep: 15,
  params: {
    filletRadius: 10,
    offsetDist: 15,
    polySides: 6
  },
  draft: null,
  dragState: null,
  spaceDown: false,
  lastMouseScreen: { x: 200, y: 200 },
  lastWorldPt: { x: 100, y: 100 },
  snapResult: null,
  previewEntities: []
};

// DOM Elements
const canvas = document.getElementById('cad-canvas');
const ctx = canvas.getContext('2d');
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

function cloneEntities(list) {
  return JSON.parse(JSON.stringify(list));
}

function pushHistory() {
  state.history.push(cloneEntities(state.entities));
  if (state.history.length > 80) state.history.shift();
  state.redoStack = [];
}

function saveToStorage() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        entities: state.entities,
        isBlueprint: state.isBlueprint
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.entities)) {
      state.entities = parsed.entities;
    }
    if (parsed.isBlueprint) {
      state.isBlueprint = true;
      document.body.classList.add('theme-blueprint');
    }
    return true;
  } catch {
    return false;
  }
}

function undo() {
  if (!state.history.length) return;
  state.redoStack.push(cloneEntities(state.entities));
  state.entities = state.history.pop();
  state.selectedIds.clear();
  cancelDraft();
  refreshUI();
}

function redo() {
  if (!state.redoStack.length) return;
  state.history.push(cloneEntities(state.entities));
  state.entities = state.redoStack.pop();
  state.selectedIds.clear();
  cancelDraft();
  refreshUI();
}

function fitSheetToView() {
  const rect = stageEl.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const pad = 42;
  const zx = (rect.width - pad * 2) / SHEET_WIDTH;
  const zy = (rect.height - pad * 2) / SHEET_HEIGHT;
  const zoom = Math.max(0.8, Math.min(10, Math.min(zx, zy)));
  state.view.zoom = zoom;
  state.view.offsetX = (rect.width - SHEET_WIDTH * zoom) / 2;
  state.view.offsetY = (rect.height + SHEET_HEIGHT * zoom) / 2;
  updateZoomReadout();
  requestRender();
}

function resizeCanvas() {
  const rect = stageEl.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.floor(rect.width * dpr));
  canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  requestRender();
}

function updateZoomReadout() {
  const pct = Math.round((state.view.zoom / 3.4) * 100);
  zoomReadoutEl.textContent = `${pct}%`;
}

let renderQueued = false;
function requestRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    const rect = stageEl.getBoundingClientRect();
    renderCanvas(ctx, rect.width, rect.height, state);
  });
}

function refreshUI() {
  renderPathFinder();
  renderProperties();
  updateStatusBar();
  saveToStorage();
  requestRender();
}

function updateStatusBar() {
  statusToolEl.textContent = `Tool: ${state.tool}`;
  statusSnapEl.textContent = `Snap: ${state.snapResult?.kind || 'None'}`;
  statusSelEl.textContent = `Selected: ${state.selectedIds.size}`;
}

function describeEntity(e) {
  if (e.type === 'line') {
    const len = Math.hypot(e.x2 - e.x1, e.y2 - e.y1);
    const ang = radToDeg(Math.atan2(e.y2 - e.y1, e.x2 - e.x1));
    return `Line (${len.toFixed(1)}mm @ ${ang.toFixed(0)}°)`;
  }
  if (e.type === 'circle') return `Circle (R${e.r.toFixed(1)}mm)`;
  if (e.type === 'arc') return `Arc (R${e.r.toFixed(1)}mm)`;
  if (e.type === 'point') return `Point (${e.x.toFixed(0)}, ${e.y.toFixed(0)})`;
  if (e.type === 'label') return `Text "${e.text}"`;
  if (e.type === 'dimension') return `Dim (${e.dimType})`;
  return e.type;
}

function renderPathFinder() {
  entityCountEl.textContent = String(state.entities.length);
  if (!state.entities.length) {
    pathfinderEl.innerHTML = `<div class="empty-state">No geometry yet. Use Line (L), Circle (C), or Rectangle (R) to start drafting.</div>`;
    return;
  }
  pathfinderEl.innerHTML = '';
  state.entities.forEach((ent) => {
    const row = document.createElement('div');
    row.className = 'pf-item' + (state.selectedIds.has(ent.id) ? ' selected' : '');
    const main = document.createElement('div');
    main.className = 'pf-main';
    main.innerHTML = `<span>${describeEntity(ent)}</span>`;
    const tag = document.createElement('span');
    tag.className = 'pf-style-tag';
    tag.textContent = ent.style || 'dim';
    const del = document.createElement('button');
    del.className = 'pf-del';
    del.textContent = '✕';
    del.title = 'Delete';
    del.addEventListener('click', (ev) => {
      ev.stopPropagation();
      pushHistory();
      state.entities = state.entities.filter((x) => x.id !== ent.id);
      state.selectedIds.delete(ent.id);
      refreshUI();
    });
    row.appendChild(main);
    row.appendChild(tag);
    row.appendChild(del);
    row.addEventListener('click', (ev) => {
      if (!ev.shiftKey) state.selectedIds.clear();
      if (state.selectedIds.has(ent.id)) state.selectedIds.delete(ent.id);
      else state.selectedIds.add(ent.id);
      refreshUI();
    });
    pathfinderEl.appendChild(row);
  });
}

function renderProperties() {
  if (state.selectedIds.size === 0) {
    propertiesEl.innerHTML = `<div class="empty-state">Select any entity to inspect or edit exact coordinates and style.</div>`;
    return;
  }
  if (state.selectedIds.size > 1) {
    propertiesEl.innerHTML = `
      <div class="empty-state">${state.selectedIds.size} entities selected.</div>
      <div class="prop-row">
        <label>Line Style</label>
        <select id="bulk-style-select">
          <option value="">— Change Style —</option>
          <option value="visible">Visible</option>
          <option value="projection">Projection</option>
          <option value="hidden">Hidden</option>
          <option value="center">Center</option>
        </select>
      </div>
    `;
    const bulkSel = document.getElementById('bulk-style-select');
    bulkSel.addEventListener('change', () => {
      if (!bulkSel.value) return;
      pushHistory();
      state.entities.forEach((e) => {
        if (state.selectedIds.has(e.id) && e.type !== 'dimension') e.style = bulkSel.value;
      });
      refreshUI();
    });
    return;
  }

  const ent = state.entities.find((e) => state.selectedIds.has(e.id));
  if (!ent) return;

  const rows = [];
  const addNum = (label, key, val) => {
    rows.push(`<div class="prop-row"><label>${label}</label><input type="number" step="0.5" data-prop="${key}" value="${Number(val).toFixed(2)}"/></div>`);
  };

  if (ent.type !== 'dimension') {
    rows.push(`
      <div class="prop-row">
        <label>Style</label>
        <select data-prop="style">
          <option value="visible" ${ent.style === 'visible' ? 'selected' : ''}>Visible Edge</option>
          <option value="projection" ${ent.style === 'projection' ? 'selected' : ''}>Projection</option>
          <option value="hidden" ${ent.style === 'hidden' ? 'selected' : ''}>Hidden Dashed</option>
          <option value="center" ${ent.style === 'center' ? 'selected' : ''}>Center Axis</option>
        </select>
      </div>
    `);
  }

  if (ent.type === 'line') {
    const len = Math.hypot(ent.x2 - ent.x1, ent.y2 - ent.y1);
    const ang = radToDeg(Math.atan2(ent.y2 - ent.y1, ent.x2 - ent.x1));
    addNum('X1 (mm)', 'x1', ent.x1);
    addNum('Y1 (mm)', 'y1', ent.y1);
    addNum('X2 (mm)', 'x2', ent.x2);
    addNum('Y2 (mm)', 'y2', ent.y2);
    addNum('Length', '_len', len);
    addNum('Angle (°)', '_ang', ang);
  } else if (ent.type === 'circle' || ent.type === 'arc') {
    addNum('Center X', 'cx', ent.cx);
    addNum('Center Y', 'cy', ent.cy);
    addNum('Radius', 'r', ent.r);
  } else if (ent.type === 'point') {
    addNum('X (mm)', 'x', ent.x);
    addNum('Y (mm)', 'y', ent.y);
  } else if (ent.type === 'label') {
    rows.push(`<div class="prop-row"><label>Text</label><input type="text" data-prop="text" value="${ent.text.replace(/"/g, '&quot;')}"/></div>`);
    addNum('X (mm)', 'x', ent.x);
    addNum('Y (mm)', 'y', ent.y);
  }

  propertiesEl.innerHTML = rows.join('');
  propertiesEl.querySelectorAll('input, select').forEach((el) => {
    el.addEventListener('change', () => {
      const prop = el.dataset.prop;
      pushHistory();
      if (prop === 'style' || prop === 'text') {
        ent[prop] = el.value;
      } else if (prop === '_len') {
        const newLen = Math.max(0.1, parseFloat(el.value) || 1);
        const ang = Math.atan2(ent.y2 - ent.y1, ent.x2 - ent.x1);
        ent.x2 = ent.x1 + newLen * Math.cos(ang);
        ent.y2 = ent.y1 + newLen * Math.sin(ang);
      } else if (prop === '_ang') {
        const len = Math.hypot(ent.x2 - ent.x1, ent.y2 - ent.y1);
        const rad = degToRad(parseFloat(el.value) || 0);
        ent.x2 = ent.x1 + len * Math.cos(rad);
        ent.y2 = ent.y1 + len * Math.sin(rad);
      } else {
        const num = parseFloat(el.value);
        if (!Number.isNaN(num)) {
          if (prop === 'r' && num <= 0.1) return;
          ent[prop] = num;
        }
      }
      refreshUI();
    });
  });
}

function setTool(toolName) {
  cancelDraft();
  state.tool = toolName;
  document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tool === toolName);
  });
  promptTextEl.textContent = TOOL_PROMPTS[toolName] || '';
  canvas.style.cursor = toolName === 'pan' ? 'grab' : toolName === 'select' ? 'default' : 'crosshair';
  updateSubbarForTool();
  updateStatusBar();
  requestRender();
}

function updateSubbarForTool() {
  subbarCopyWrap.classList.add('hidden');
  subbarFinishBtn.classList.add('hidden');

  if (state.tool === 'move' || state.tool === 'mirror' || state.tool === 'rotate') {
    toolSubbar.classList.remove('hidden');
    subbarCopyWrap.classList.remove('hidden');
    if (state.tool === 'mirror') {
      subbarCopyMode.checked = true;
      toolSubbarText.textContent = state.selectedIds.size
        ? `Mirroring ${state.selectedIds.size} item(s): click mirror line`
        : 'Select entities first, then click mirror line';
    } else if (state.tool === 'move') {
      toolSubbarText.textContent = state.selectedIds.size
        ? `Moving ${state.selectedIds.size} item(s): click base point`
        : 'Click an entity to select, or select multiple with Select tool';
    } else {
      toolSubbarText.textContent = state.selectedIds.size
        ? `Rotating ${state.selectedIds.size} item(s): click pivot point`
        : 'Select entities first, then click pivot';
    }
  } else if (state.tool === 'line' && state.draft?.points?.length >= 2) {
    toolSubbar.classList.remove('hidden');
    toolSubbarText.textContent = 'Line chain active (Esc / Right-click to finish)';
    subbarFinishBtn.classList.remove('hidden');
  } else {
    toolSubbar.classList.add('hidden');
  }
}

function cancelDraft() {
  state.draft = null;
  state.previewEntities = [];
  hideHUD();
  hideLabelPopover();
  updateSubbarForTool();
  requestRender();
}

function showHUD(screenPt, mode) {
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
}

function hideHUD() {
  hudEl.classList.add('hidden');
  hudInput1.value = '';
  hudInput2.value = '';
}

function updateHUDValues(v1, v2 = null) {
  if (document.activeElement !== hudInput1) hudInput1.value = v1;
  if (v2 !== null && document.activeElement !== hudInput2) hudInput2.value = v2;
}

function hideLabelPopover() {
  labelPopover.classList.add('hidden');
  labelTextInput.value = '';
}

function computeActivePoint(rawWorldPt) {
  let anchor = null;
  if (state.draft?.points?.length) {
    anchor = state.draft.points[state.draft.points.length - 1];
  } else if (state.draft?.center) {
    anchor = state.draft.center;
  } else if (state.draft?.basePt) {
    anchor = state.draft.basePt;
  }

  const snapRes = findBestSnap(rawWorldPt, state.entities, state.snapConfig, state.view.zoom, anchor);
  let pt = snapRes.point;

  if (
    anchor &&
    (!snapRes.kind || snapRes.kind === 'Grid') &&
    state.angleSnapStep > 0 &&
    (state.tool === 'line' || state.tool === 'move')
  ) {
    const dx = pt.x - anchor.x;
    const dy = pt.y - anchor.y;
    const len = Math.hypot(dx, dy);
    if (len > 0.5) {
      const ang = radToDeg(Math.atan2(dy, dx));
      const nearest = Math.round(ang / state.angleSnapStep) * state.angleSnapStep;
      if (Math.abs(ang - nearest) <= 3.5) {
        const rad = degToRad(nearest);
        pt = { x: anchor.x + len * Math.cos(rad), y: anchor.y + len * Math.sin(rad) };
        snapRes.point = pt;
        snapRes.kind = `${nearest}°`;
      }
    }
  }

  state.snapResult = snapRes;
  return pt;
}

function currentLineStyle() {
  return state.constructionMode ? 'projection' : state.lineStyle;
}

function buildRectangleLines(p1, p2, style) {
  return [
    { id: genId('line'), type: 'line', x1: p1.x, y1: p1.y, x2: p2.x, y2: p1.y, style },
    { id: genId('line'), type: 'line', x1: p2.x, y1: p1.y, x2: p2.x, y2: p2.y, style },
    { id: genId('line'), type: 'line', x1: p2.x, y1: p2.y, x2: p1.x, y2: p2.y, style },
    { id: genId('line'), type: 'line', x1: p1.x, y1: p2.y, x2: p1.x, y2: p1.y, style }
  ];
}

function buildPolygonLines(center, vertex, sides, style) {
  const r = dist(center, vertex);
  const startAng = Math.atan2(vertex.y - center.y, vertex.x - center.x);
  const lines = [];
  for (let i = 0; i < sides; i++) {
    const a1 = startAng + (i * Math.PI * 2) / sides;
    const a2 = startAng + ((i + 1) * Math.PI * 2) / sides;
    lines.push({
      id: genId('line'),
      type: 'line',
      x1: center.x + r * Math.cos(a1),
      y1: center.y + r * Math.sin(a1),
      x2: center.x + r * Math.cos(a2),
      y2: center.y + r * Math.sin(a2),
      style
    });
  }
  return lines;
}

function updatePreview(worldPt, screenPt) {
  state.previewEntities = [];
  const style = currentLineStyle();

  if (state.tool === 'line' && state.draft?.points?.length) {
    const p0 = state.draft.points[state.draft.points.length - 1];
    state.previewEntities = [{ id: 'prev', type: 'line', x1: p0.x, y1: p0.y, x2: worldPt.x, y2: worldPt.y, style }];
    const len = dist(p0, worldPt);
    const ang = radToDeg(Math.atan2(worldPt.y - p0.y, worldPt.x - p0.x));
    showHUD(screenPt, 'polar');
    updateHUDValues(len.toFixed(1), ang.toFixed(1));
    return;
  }

  if (state.tool === 'rect2p' && state.draft?.p1) {
    const p1 = state.draft.p1;
    state.previewEntities = buildRectangleLines(p1, worldPt, style);
    showHUD(screenPt, 'rect');
    updateHUDValues(Math.abs(worldPt.x - p1.x).toFixed(1), Math.abs(worldPt.y - p1.y).toFixed(1));
    return;
  }

  if (state.tool === 'rectcenter' && state.draft?.center) {
    const c = state.draft.center;
    const dx = worldPt.x - c.x;
    const dy = worldPt.y - c.y;
    state.previewEntities = buildRectangleLines({ x: c.x - dx, y: c.y - dy }, { x: c.x + dx, y: c.y + dy }, style);
    showHUD(screenPt, 'rect');
    updateHUDValues((Math.abs(dx) * 2).toFixed(1), (Math.abs(dy) * 2).toFixed(1));
    return;
  }

  if (state.tool === 'circle' && state.draft?.center) {
    const r = dist(state.draft.center, worldPt);
    state.previewEntities = [{ id: 'prev', type: 'circle', cx: state.draft.center.x, cy: state.draft.center.y, r, style }];
    showHUD(screenPt, 'radius');
    updateHUDValues(r.toFixed(1));
    return;
  }

  if (state.tool === 'circle3p' && state.draft?.points?.length === 2) {
    const c = circleFrom3Points(state.draft.points[0], state.draft.points[1], worldPt);
    if (c) state.previewEntities = [{ id: 'prev', type: 'circle', ...c, style }];
    return;
  }

  if (state.tool === 'arc3p' && state.draft?.points?.length === 2) {
    const a = arcFrom3Points(state.draft.points[0], state.draft.points[1], worldPt);
    if (a) state.previewEntities = [{ id: 'prev', type: 'arc', ...a, style }];
    return;
  }

  if (state.tool === 'polygon' && state.draft?.center) {
    const r = dist(state.draft.center, worldPt);
    state.previewEntities = buildPolygonLines(state.draft.center, worldPt, state.params.polySides, style);
    showHUD(screenPt, 'radius');
    updateHUDValues(r.toFixed(1));
    return;
  }

  if (state.tool === 'offset' && state.draft?.target) {
    const off = offsetEntity(state.draft.target, worldPt, state.params.offsetDist);
    if (off) state.previewEntities = [off];
    return;
  }

  if (state.tool === 'move' && state.draft?.basePt) {
    const dx = worldPt.x - state.draft.basePt.x;
    const dy = worldPt.y - state.draft.basePt.y;
    const selected = state.entities.filter((e) => state.selectedIds.has(e.id));
    state.previewEntities = selected.map((e) => translateEntity(e, dx, dy, true));
    showHUD(screenPt, 'polar');
    updateHUDValues(Math.hypot(dx, dy).toFixed(1), radToDeg(Math.atan2(dy, dx)).toFixed(1));
    return;
  }

  if (state.tool === 'rotate' && state.draft?.pivot) {
    const rad = Math.atan2(worldPt.y - state.draft.pivot.y, worldPt.x - state.draft.pivot.x);
    const selected = state.entities.filter((e) => state.selectedIds.has(e.id));
    state.previewEntities = selected.map((e) => rotateEntity(e, state.draft.pivot, rad, true));
    showHUD(screenPt, 'angle');
    updateHUDValues(radToDeg(rad).toFixed(1));
    return;
  }

  if (state.tool === 'dimension' && state.draft?.line) {
    const l = state.draft.line;
    const dx = l.x2 - l.x1;
    const dy = l.y2 - l.y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const off = (worldPt.x - l.x1) * nx + (worldPt.y - l.y1) * ny;
    state.previewEntities = [
      { id: 'prev', type: 'dimension', dimType: 'linear', x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2, offset: off }
    ];
  }
}

function findHitEntity(worldPt) {
  const tol = 7 / state.view.zoom;
  for (let i = state.entities.length - 1; i >= 0; i--) {
    if (hitTestEntity(state.entities[i], worldPt, tol)) {
      return state.entities[i];
    }
  }
  return null;
}

function commitHUDInput() {
  const v1 = parseFloat(hudInput1.value);
  const v2 = parseFloat(hudInput2.value);
  if (Number.isNaN(v1)) return;
  const style = currentLineStyle();

  if (state.tool === 'line' && state.draft?.points?.length) {
    const p0 = state.draft.points[state.draft.points.length - 1];
    const angDeg = Number.isNaN(v2)
      ? radToDeg(Math.atan2(state.lastWorldPt.y - p0.y, state.lastWorldPt.x - p0.x))
      : v2;
    const rad = degToRad(angDeg);
    const p1 = { x: p0.x + v1 * Math.cos(rad), y: p0.y + v1 * Math.sin(rad) };
    pushHistory();
    state.entities.push({ id: genId('line'), type: 'line', x1: p0.x, y1: p0.y, x2: p1.x, y2: p1.y, style });
    state.draft.points.push(p1);
    updateSubbarForTool();
    refreshUI();
    return;
  }

  if (state.tool === 'rect2p' && state.draft?.p1) {
    const p1 = state.draft.p1;
    const h = Number.isNaN(v2) ? v1 : v2;
    const sx = state.lastWorldPt.x >= p1.x ? 1 : -1;
    const sy = state.lastWorldPt.y >= p1.y ? 1 : -1;
    pushHistory();
    state.entities.push(...buildRectangleLines(p1, { x: p1.x + sx * v1, y: p1.y + sy * h }, style));
    cancelDraft();
    refreshUI();
    return;
  }

  if (state.tool === 'rectcenter' && state.draft?.center) {
    const c = state.draft.center;
    const h = Number.isNaN(v2) ? v1 : v2;
    pushHistory();
    state.entities.push(
      ...buildRectangleLines({ x: c.x - v1 / 2, y: c.y - h / 2 }, { x: c.x + v1 / 2, y: c.y + h / 2 }, style)
    );
    cancelDraft();
    refreshUI();
    return;
  }

  if (state.tool === 'circle' && state.draft?.center && v1 > 0) {
    pushHistory();
    state.entities.push({ id: genId('circle'), type: 'circle', cx: state.draft.center.x, cy: state.draft.center.y, r: v1, style });
    cancelDraft();
    refreshUI();
    return;
  }

  if (state.tool === 'polygon' && state.draft?.center && v1 > 0) {
    const c = state.draft.center;
    const ang = Math.atan2(state.lastWorldPt.y - c.y, state.lastWorldPt.x - c.x);
    const vtx = { x: c.x + v1 * Math.cos(ang), y: c.y + v1 * Math.sin(ang) };
    pushHistory();
    state.entities.push(...buildPolygonLines(c, vtx, state.params.polySides, style));
    cancelDraft();
    refreshUI();
    return;
  }

  if (state.tool === 'move' && state.draft?.basePt) {
    const angDeg = Number.isNaN(v2)
      ? radToDeg(Math.atan2(state.lastWorldPt.y - state.draft.basePt.y, state.lastWorldPt.x - state.draft.basePt.x))
      : v2;
    const rad = degToRad(angDeg);
    applyMove(v1 * Math.cos(rad), v1 * Math.sin(rad));
    return;
  }

  if (state.tool === 'rotate' && state.draft?.pivot) {
    applyRotate(degToRad(v1));
  }
}

function applyMove(dx, dy) {
  const copy = subbarCopyMode.checked;
  pushHistory();
  if (copy) {
    const clones = state.entities.filter((e) => state.selectedIds.has(e.id)).map((e) => translateEntity(e, dx, dy, true));
    state.entities.push(...clones);
  } else {
    state.entities = state.entities.map((e) => (state.selectedIds.has(e.id) ? translateEntity(e, dx, dy, false) : e));
  }
  cancelDraft();
  refreshUI();
}

function applyRotate(rad) {
  const copy = subbarCopyMode.checked;
  const pivot = state.draft.pivot;
  pushHistory();
  if (copy) {
    const clones = state.entities.filter((e) => state.selectedIds.has(e.id)).map((e) => rotateEntity(e, pivot, rad, true));
    state.entities.push(...clones);
  } else {
    state.entities = state.entities.map((e) => (state.selectedIds.has(e.id) ? rotateEntity(e, pivot, rad, false) : e));
  }
  cancelDraft();
  refreshUI();
}

// Mouse / Canvas interactions
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (state.draft) cancelDraft();
});

canvas.addEventListener('mousedown', (e) => {
  const rect = canvas.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top;
  state.lastMouseScreen = { x: sx, y: sy };

  if (e.button === 1 || (e.button === 0 && (state.tool === 'pan' || state.spaceDown))) {
    state.dragState = { mode: 'pan', startX: sx, startY: sy, origOX: state.view.offsetX, origOY: state.view.offsetY };
    canvas.style.cursor = 'grabbing';
    return;
  }

  if (e.button !== 0) return;

  const rawPt = screenToWorld(sx, sy, state.view);
  const pt = computeActivePoint(rawPt);
  state.lastWorldPt = pt;
  const style = currentLineStyle();

  if (state.tool === 'select') {
    if (state.selectedIds.size === 1) {
      const sel = state.entities.find((x) => state.selectedIds.has(x.id));
      if (sel && sel.type === 'line') {
        const tol = 9 / state.view.zoom;
        if (dist(rawPt, { x: sel.x1, y: sel.y1 }) <= tol) {
          pushHistory();
          state.dragState = { mode: 'endpoint', entity: sel, end: 1 };
          return;
        }
        if (dist(rawPt, { x: sel.x2, y: sel.y2 }) <= tol) {
          pushHistory();
          state.dragState = { mode: 'endpoint', entity: sel, end: 2 };
          return;
        }
      }
    }

    const hit = findHitEntity(rawPt);
    if (hit) {
      if (e.shiftKey) {
        if (state.selectedIds.has(hit.id)) state.selectedIds.delete(hit.id);
        else state.selectedIds.add(hit.id);
      } else if (!state.selectedIds.has(hit.id)) {
        state.selectedIds.clear();
        state.selectedIds.add(hit.id);
      }
      state.dragState = {
        mode: 'moveEntity',
        startWorld: rawPt,
        origEntities: cloneEntities(state.entities),
        moved: false
      };
    } else if (!e.shiftKey) {
      state.selectedIds.clear();
    }
    refreshUI();
    return;
  }

  if (state.tool === 'line') {
    if (!state.draft) {
      state.draft = { points: [pt] };
      updateSubbarForTool();
    } else {
      const prev = state.draft.points[state.draft.points.length - 1];
      if (dist(prev, pt) > 0.1) {
        pushHistory();
        state.entities.push({ id: genId('line'), type: 'line', x1: prev.x, y1: prev.y, x2: pt.x, y2: pt.y, style });
        state.draft.points.push(pt);
        updateSubbarForTool();
        refreshUI();
      }
    }
    return;
  }

  if (state.tool === 'rect2p') {
    if (!state.draft) {
      state.draft = { p1: pt };
    } else if (dist(state.draft.p1, pt) > 0.5) {
      pushHistory();
      state.entities.push(...buildRectangleLines(state.draft.p1, pt, style));
      cancelDraft();
      refreshUI();
    }
    return;
  }

  if (state.tool === 'rectcenter') {
    if (!state.draft) {
      state.draft = { center: pt };
    } else {
      const dx = pt.x - state.draft.center.x;
      const dy = pt.y - state.draft.center.y;
      if (Math.hypot(dx, dy) > 0.5) {
        pushHistory();
        state.entities.push(
          ...buildRectangleLines(
            { x: state.draft.center.x - dx, y: state.draft.center.y - dy },
            { x: state.draft.center.x + dx, y: state.draft.center.y + dy },
            style
          )
        );
        cancelDraft();
        refreshUI();
      }
    }
    return;
  }

  if (state.tool === 'circle') {
    if (!state.draft) {
      state.draft = { center: pt };
    } else {
      const r = dist(state.draft.center, pt);
      if (r > 0.2) {
        pushHistory();
        state.entities.push({ id: genId('circle'), type: 'circle', cx: state.draft.center.x, cy: state.draft.center.y, r, style });
        cancelDraft();
        refreshUI();
      }
    }
    return;
  }

  if (state.tool === 'circle3p') {
    if (!state.draft) state.draft = { points: [pt] };
    else if (state.draft.points.length < 2) state.draft.points.push(pt);
    else {
      const c = circleFrom3Points(state.draft.points[0], state.draft.points[1], pt);
      if (c) {
        pushHistory();
        state.entities.push({ id: genId('circle'), type: 'circle', ...c, style });
        cancelDraft();
        refreshUI();
      }
    }
    return;
  }

  if (state.tool === 'arc3p') {
    if (!state.draft) state.draft = { points: [pt] };
    else if (state.draft.points.length < 2) state.draft.points.push(pt);
    else {
      const a = arcFrom3Points(state.draft.points[0], state.draft.points[1], pt);
      if (a) {
        pushHistory();
        state.entities.push({ id: genId('arc'), type: 'arc', ...a, style });
        cancelDraft();
        refreshUI();
      }
    }
    return;
  }

  if (state.tool === 'polygon') {
    if (!state.draft) {
      state.draft = { center: pt };
    } else if (dist(state.draft.center, pt) > 0.5) {
      pushHistory();
      state.entities.push(...buildPolygonLines(state.draft.center, pt, state.params.polySides, style));
      cancelDraft();
      refreshUI();
    }
    return;
  }

  if (state.tool === 'point') {
    pushHistory();
    state.entities.push({ id: genId('point'), type: 'point', x: pt.x, y: pt.y, style });
    refreshUI();
    return;
  }

  if (state.tool === 'xyline') {
    pushHistory();
    const y = pt.y;
    state.entities.push(
      { id: genId('line'), type: 'line', x1: 45, y1: y, x2: 250, y2: y, style: 'visible' },
      { id: genId('label'), type: 'label', x: 38, y: y - 1, text: 'X', style: 'visible' },
      { id: genId('label'), type: 'label', x: 253, y: y - 1, text: 'Y', style: 'visible' },
      { id: genId('label'), type: 'label', x: 50, y: y + 3, text: 'VP', style: 'visible' },
      { id: genId('label'), type: 'label', x: 50, y: y - 6, text: 'HP', style: 'visible' }
    );
    refreshUI();
    return;
  }

  if (state.tool === 'trim') {
    const hit = findHitEntity(rawPt);
    if (!hit) return;
    const res = trimEntityAtPoint(hit, rawPt, state.entities);
    if (res) {
      pushHistory();
      state.entities = state.entities.filter((x) => x.id !== res.removeId).concat(res.add);
      refreshUI();
    } else {
      promptTextEl.textContent = 'Trim: No intersecting boundary found on that entity.';
    }
    return;
  }

  if (state.tool === 'extend') {
    const hit = findHitEntity(rawPt);
    if (!hit || hit.type !== 'line') return;
    const updated = extendLineAtPoint(hit, rawPt, state.entities);
    if (updated) {
      pushHistory();
      state.entities = state.entities.map((x) => (x.id === hit.id ? updated : x));
      refreshUI();
    } else {
      promptTextEl.textContent = 'Extend: No boundary found along that ray.';
    }
    return;
  }

  if (state.tool === 'offset') {
    if (!state.draft) {
      const hit = findHitEntity(rawPt);
      if (hit && (hit.type === 'line' || hit.type === 'circle' || hit.type === 'arc')) {
        state.draft = { target: hit };
        promptTextEl.textContent = `Offset: Click on the side to place copy (${state.params.offsetDist} mm).`;
      }
    } else {
      const off = offsetEntity(state.draft.target, rawPt, state.params.offsetDist);
      if (off) {
        pushHistory();
        state.entities.push(off);
        cancelDraft();
        refreshUI();
      }
    }
    return;
  }

  if (state.tool === 'fillet' || state.tool === 'chamfer') {
    const hit = findHitEntity(rawPt);
    if (!hit || hit.type !== 'line') return;
    if (!state.draft) {
      state.draft = { firstLine: hit };
      state.selectedIds.clear();
      state.selectedIds.add(hit.id);
      requestRender();
    } else if (state.draft.firstLine.id !== hit.id) {
      const res =
        state.tool === 'fillet'
          ? computeFillet(state.draft.firstLine, hit, state.params.filletRadius)
          : computeChamfer(state.draft.firstLine, hit, state.params.filletRadius);
      if (res) {
        pushHistory();
        state.entities = state.entities.map((x) => {
          if (x.id === res.newL1.id) return res.newL1;
          if (x.id === res.newL2.id) return res.newL2;
          return x;
        });
        state.entities.push(res.arc || res.chamferLine);
        state.selectedIds.clear();
        cancelDraft();
        refreshUI();
      } else {
        promptTextEl.textContent = 'Corner radius/setback is too large or lines are parallel.';
        state.selectedIds.clear();
        cancelDraft();
      }
    }
    return;
  }

  if (state.tool === 'mirror') {
    if (!state.selectedIds.size) {
      const hit = findHitEntity(rawPt);
      if (hit) {
        state.selectedIds.add(hit.id);
        updateSubbarForTool();
        refreshUI();
      }
      return;
    }
    const axis = findHitEntity(rawPt);
    if (axis && axis.type === 'line') {
      const copy = subbarCopyMode.checked;
      pushHistory();
      const mirrored = state.entities
        .filter((e) => state.selectedIds.has(e.id) && e.id !== axis.id)
        .map((e) => mirrorEntity(e, axis))
        .filter(Boolean);
      if (copy) {
        state.entities.push(...mirrored);
      } else {
        const idsToReplace = new Set(state.selectedIds);
        state.entities = state.entities.filter((e) => !idsToReplace.has(e.id) || e.id === axis.id).concat(mirrored);
      }
      cancelDraft();
      refreshUI();
    }
    return;
  }

  if (state.tool === 'move') {
    if (!state.selectedIds.size) {
      const hit = findHitEntity(rawPt);
      if (hit) {
        state.selectedIds.add(hit.id);
        updateSubbarForTool();
        refreshUI();
      }
      return;
    }
    if (!state.draft) {
      state.draft = { basePt: pt };
      toolSubbarText.textContent = 'Click destination point or type Distance [Tab] Angle';
    } else {
      applyMove(pt.x - state.draft.basePt.x, pt.y - state.draft.basePt.y);
    }
    return;
  }

  if (state.tool === 'rotate') {
    if (!state.selectedIds.size) {
      const hit = findHitEntity(rawPt);
      if (hit) {
        state.selectedIds.add(hit.id);
        updateSubbarForTool();
        refreshUI();
      }
      return;
    }
    if (!state.draft) {
      state.draft = { pivot: pt };
      toolSubbarText.textContent = 'Click rotation angle or type Angle° [Enter]';
    } else {
      const rad = Math.atan2(pt.y - state.draft.pivot.y, pt.x - state.draft.pivot.x);
      applyRotate(rad);
    }
    return;
  }

  if (state.tool === 'dimension') {
    const hit = findHitEntity(rawPt);
    if (!state.draft) {
      if (!hit) return;
      if (hit.type === 'line') {
        state.draft = { line: hit };
        promptTextEl.textContent = 'Smart Dim: Click empty space to place Linear Dim, OR click a 2nd line for Angle Dim.';
      } else if (hit.type === 'circle' || hit.type === 'arc') {
        const ang = Math.atan2(rawPt.y - hit.cy, rawPt.x - hit.cx);
        pushHistory();
        state.entities.push({ id: genId('dim'), type: 'dimension', dimType: 'radius', cx: hit.cx, cy: hit.cy, r: hit.r, angle: ang });
        refreshUI();
      }
    } else if (state.draft.line) {
      if (hit && hit.type === 'line' && hit.id !== state.draft.line.id) {
        const l1 = state.draft.line;
        const l2 = hit;
        const inter = lineLineIntersection(l1, l2, false, false);
        if (inter) {
          const a1 = Math.atan2(
            Math.hypot(l1.y1 - inter.y, l1.x1 - inter.x) >= Math.hypot(l1.y2 - inter.y, l1.x2 - inter.x)
              ? l1.y1 - inter.y
              : l1.y2 - inter.y,
            Math.hypot(l1.y1 - inter.y, l1.x1 - inter.x) >= Math.hypot(l1.y2 - inter.y, l1.x2 - inter.x)
              ? l1.x1 - inter.x
              : l1.x2 - inter.x
          );
          const a2 = Math.atan2(
            Math.hypot(l2.y1 - inter.y, l2.x1 - inter.x) >= Math.hypot(l2.y2 - inter.y, l2.x2 - inter.x)
              ? l2.y1 - inter.y
              : l2.y2 - inter.y,
            Math.hypot(l2.y1 - inter.y, l2.x1 - inter.x) >= Math.hypot(l2.y2 - inter.y, l2.x2 - inter.x)
              ? l2.x1 - inter.x
              : l2.x2 - inter.x
          );
          const r = Math.max(12, dist(inter, rawPt));
          pushHistory();
          state.entities.push({ id: genId('dim'), type: 'dimension', dimType: 'angle', vx: inter.x, vy: inter.y, a1, a2, r });
          cancelDraft();
          refreshUI();
          return;
        }
      }
      const l = state.draft.line;
      const dx = l.x2 - l.x1;
      const dy = l.y2 - l.y1;
      const len = Math.hypot(dx, dy) || 1;
      const off = (rawPt.x - l.x1) * (-dy / len) + (rawPt.y - l.y1) * (dx / len);
      pushHistory();
      state.entities.push({
        id: genId('dim'),
        type: 'dimension',
        dimType: 'linear',
        x1: l.x1,
        y1: l.y1,
        x2: l.x2,
        y2: l.y2,
        offset: Math.abs(off) < 3 ? 10 : off
      });
      cancelDraft();
      refreshUI();
    }
    return;
  }

  if (state.tool === 'label') {
    state.draft = { labelPt: pt };
    const stageRect = stageEl.getBoundingClientRect();
    labelPopover.classList.remove('hidden');
    labelPopover.style.left = `${Math.min(stageRect.width - 235, Math.max(10, sx + 10))}px`;
    labelPopover.style.top = `${Math.min(stageRect.height - 130, Math.max(10, sy + 10))}px`;
    labelTextInput.focus();
  }
});

canvas.addEventListener('mousemove', (e) => {
  const rect = canvas.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top;
  state.lastMouseScreen = { x: sx, y: sy };

  if (state.dragState) {
    if (state.dragState.mode === 'pan') {
      state.view.offsetX = state.dragState.origOX + (sx - state.dragState.startX);
      state.view.offsetY = state.dragState.origOY + (sy - state.dragState.startY);
      requestRender();
      return;
    }
    const rawPt = screenToWorld(sx, sy, state.view);
    if (state.dragState.mode === 'endpoint') {
      const snapped = computeActivePoint(rawPt);
      if (state.dragState.end === 1) {
        state.dragState.entity.x1 = snapped.x;
        state.dragState.entity.y1 = snapped.y;
      } else {
        state.dragState.entity.x2 = snapped.x;
        state.dragState.entity.y2 = snapped.y;
      }
      refreshUI();
      return;
    }
    if (state.dragState.mode === 'moveEntity') {
      const dx = rawPt.x - state.dragState.startWorld.x;
      const dy = rawPt.y - state.dragState.startWorld.y;
      if (Math.hypot(dx, dy) > 0.6) {
        if (!state.dragState.moved) {
          state.history.push(state.dragState.origEntities);
          state.redoStack = [];
          state.dragState.moved = true;
        }
        state.entities = state.dragState.origEntities.map((ent) =>
          state.selectedIds.has(ent.id) ? translateEntity(ent, dx, dy, false) : ent
        );
        requestRender();
      }
      return;
    }
  }

  const rawPt = screenToWorld(sx, sy, state.view);
  const pt = computeActivePoint(rawPt);
  state.lastWorldPt = pt;
  cursorCoordsEl.textContent = `X: ${pt.x.toFixed(1)} mm · Y: ${pt.y.toFixed(1)} mm`;

  const hit = findHitEntity(rawPt);
  state.hoverId = hit ? hit.id : null;
  updatePreview(pt, { x: sx, y: sy });
  updateStatusBar();
  requestRender();
});

window.addEventListener('mouseup', () => {
  if (state.dragState) {
    if (state.dragState.mode === 'moveEntity' && state.dragState.moved) {
      refreshUI();
    }
    state.dragState = null;
    canvas.style.cursor = state.tool === 'pan' ? 'grab' : state.tool === 'select' ? 'default' : 'crosshair';
  }
});

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const before = screenToWorld(sx, sy, state.view);
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nextZoom = Math.max(0.6, Math.min(25, state.view.zoom * factor));
    state.view.zoom = nextZoom;
    state.view.offsetX = sx - before.x * nextZoom;
    state.view.offsetY = sy + before.y * nextZoom;
    updateZoomReadout();
    requestRender();
  },
  { passive: false }
);

window.addEventListener('keydown', (e) => {
  const activeTag = document.activeElement?.tagName;
  const inHUD = document.activeElement === hudInput1 || document.activeElement === hudInput2;

  if (inHUD) {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitHUDInput();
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
      cancelDraft();
    }
    return;
  }

  if (activeTag === 'INPUT' || activeTag === 'SELECT' || activeTag === 'TEXTAREA') {
    if (e.key === 'Escape') hideLabelPopover();
    return;
  }

  if (e.code === 'Space') {
    e.preventDefault();
    state.spaceDown = true;
    canvas.style.cursor = 'grab';
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redo();
    return;
  }

  if (!hudEl.classList.contains('hidden') && (/^[0-9.\-]$/.test(e.key) || e.key === 'Tab')) {
    e.preventDefault();
    hudInput1.focus();
    if (e.key === 'Tab') {
      hudInput1.select();
    } else {
      hudInput1.value = e.key;
    }
    return;
  }

  if (e.key === 'Escape') {
    if (state.draft) cancelDraft();
    else setTool('select');
    return;
  }

  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (state.selectedIds.size) {
      pushHistory();
      state.entities = state.entities.filter((x) => !state.selectedIds.has(x.id));
      state.selectedIds.clear();
      refreshUI();
    }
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
  if (keyMap[k]) {
    setTool(keyMap[k]);
  } else if (k === 'q') {
    toggleConstructionMode();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    state.spaceDown = false;
    canvas.style.cursor = state.tool === 'pan' ? 'grab' : state.tool === 'select' ? 'default' : 'crosshair';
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
  btn.addEventListener('click', () => setTool(btn.dataset.tool));
});

const constructionBtn = document.getElementById('btn-toggle-construction');
function toggleConstructionMode() {
  state.constructionMode = !state.constructionMode;
  constructionBtn.classList.toggle('active', state.constructionMode);
  promptTextEl.textContent = state.constructionMode
    ? 'Construction / Projection Mode ON: New geometry uses thin projection lines.'
    : 'Construction Mode OFF: Using selected Line Style.';
}
constructionBtn.addEventListener('click', toggleConstructionMode);

document.getElementById('active-line-style').addEventListener('change', (e) => {
  state.lineStyle = e.target.value;
});
document.getElementById('param-fillet-radius').addEventListener('change', (e) => {
  state.params.filletRadius = Math.max(0.5, parseFloat(e.target.value) || 10);
});
document.getElementById('param-offset-dist').addEventListener('change', (e) => {
  state.params.offsetDist = Math.max(0.5, parseFloat(e.target.value) || 15);
});
document.getElementById('param-poly-sides').addEventListener('change', (e) => {
  state.params.polySides = Math.max(3, Math.min(12, parseInt(e.target.value, 10) || 6));
});

const snapBindings = [
  ['snap-endpoint', 'endpoint'],
  ['snap-midpoint', 'midpoint'],
  ['snap-center', 'center'],
  ['snap-intersection', 'intersection'],
  ['snap-ortho', 'ortho'],
  ['snap-grid', 'grid']
];
snapBindings.forEach(([id, key]) => {
  document.getElementById(id).addEventListener('change', (e) => {
    state.snapConfig[key] = e.target.checked;
  });
});
document.getElementById('grid-spacing').addEventListener('change', (e) => {
  const v = parseInt(e.target.value, 10) || 10;
  state.snapConfig.gridSpacing = v;
  state.viewOptions.gridSpacing = v;
  requestRender();
});
document.getElementById('angle-snap-step').addEventListener('change', (e) => {
  state.angleSnapStep = parseInt(e.target.value, 10) || 0;
});

[
  ['view-show-grid', 'showGrid'],
  ['view-show-sheet', 'showSheet'],
  ['view-show-dims', 'showDims'],
  ['view-show-origin', 'showOrigin']
].forEach(([id, key]) => {
  document.getElementById(id).addEventListener('change', (e) => {
    state.viewOptions[key] = e.target.checked;
    requestRender();
  });
});

document.getElementById('btn-zoom-in').addEventListener('click', () => {
  state.view.zoom = Math.min(25, state.view.zoom * 1.2);
  updateZoomReadout();
  requestRender();
});
document.getElementById('btn-zoom-out').addEventListener('click', () => {
  state.view.zoom = Math.max(0.6, state.view.zoom / 1.2);
  updateZoomReadout();
  requestRender();
});
document.getElementById('btn-zoom-fit').addEventListener('click', fitSheetToView);

document.getElementById('btn-undo').addEventListener('click', undo);
document.getElementById('btn-redo').addEventListener('click', redo);
document.getElementById('btn-delete-selected').addEventListener('click', () => {
  if (!state.selectedIds.size) return;
  pushHistory();
  state.entities = state.entities.filter((e) => !state.selectedIds.has(e.id));
  state.selectedIds.clear();
  refreshUI();
});
const clearAll = () => {
  if (!state.entities.length) return;
  pushHistory();
  state.entities = [];
  state.selectedIds.clear();
  cancelDraft();
  refreshUI();
};
document.getElementById('btn-clear-sheet').addEventListener('click', clearAll);
document.getElementById('btn-new').addEventListener('click', clearAll);

document.getElementById('btn-toggle-theme').addEventListener('click', () => {
  state.isBlueprint = !state.isBlueprint;
  document.body.classList.toggle('theme-blueprint', state.isBlueprint);
  saveToStorage();
  requestRender();
});

document.getElementById('btn-save-json').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ entities: state.entities }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'solid-edge-drafting.json';
  a.click();
});

const fileOpenInput = document.getElementById('file-open-input');
document.getElementById('btn-load-json').addEventListener('click', () => fileOpenInput.click());
fileOpenInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result));
      if (Array.isArray(data.entities)) {
        pushHistory();
        state.entities = data.entities;
        state.selectedIds.clear();
        refreshUI();
      }
    } catch {
      alert('Invalid JSON drawing file.');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
});

document.getElementById('btn-export-svg').addEventListener('click', () => {
  const svg = exportEntitiesToSVG(state.entities, state.isBlueprint);
  const blob = new Blob([svg], { type: 'image/svg+xml' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'solid-edge-drawing.svg';
  a.click();
});

document.getElementById('btn-export-png').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = 'solid-edge-drawing.png';
  a.click();
});

document.querySelectorAll('.q-lbl').forEach((btn) => {
  btn.addEventListener('click', () => {
    labelTextInput.value = btn.textContent;
    labelTextInput.focus();
  });
});
function confirmLabel() {
  const text = labelTextInput.value.trim();
  if (text && state.draft?.labelPt) {
    pushHistory();
    state.entities.push({
      id: genId('label'),
      type: 'label',
      x: state.draft.labelPt.x,
      y: state.draft.labelPt.y,
      text,
      style: currentLineStyle()
    });
    refreshUI();
  }
  cancelDraft();
}
document.getElementById('btn-confirm-label').addEventListener('click', confirmLabel);
document.getElementById('btn-cancel-label').addEventListener('click', cancelDraft);
labelTextInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') confirmLabel();
  else if (e.key === 'Escape') cancelDraft();
});
subbarFinishBtn.addEventListener('click', cancelDraft);

// Boot
loadFromStorage();
window.addEventListener('resize', resizeCanvas);
resizeCanvas();
fitSheetToView();
refreshUI();
