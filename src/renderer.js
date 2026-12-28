import { getLinearDimGeometry, normAngle } from './geometry.js';

export const SHEET_WIDTH = 297; // A4 landscape mm
export const SHEET_HEIGHT = 210;

export function worldToScreen(pt, view) {
  return {
    x: view.offsetX + pt.x * view.zoom,
    y: view.offsetY - pt.y * view.zoom
  };
}

export function screenToWorld(px, py, view) {
  return {
    x: (px - view.offsetX) / view.zoom,
    y: (view.offsetY - py) / view.zoom
  };
}

function getPalette(isBlueprint) {
  if (isBlueprint) {
    return {
      canvasBg: '#0b1120',
      sheetBg: '#0f1b2e',
      sheetShadow: 'rgba(0,0,0,0.45)',
      sheetBorder: '#38bdf8',
      minorGrid: '#16263f',
      majorGrid: '#22385b',
      visible: '#f8fafc',
      projection: '#64748b',
      hidden: '#94a3b8',
      center: '#38bdf8',
      selected: '#f59e0b',
      hover: '#22d3ee',
      dimColor: '#38bdf8',
      labelColor: '#f8fafc',
      snapColor: '#4ade80',
      guideColor: '#22d3ee',
      previewColor: '#60a5fa'
    };
  }
  return {
    canvasBg: '#cbd5e1',
    sheetBg: '#ffffff',
    sheetShadow: 'rgba(15, 23, 42, 0.14)',
    sheetBorder: '#334155',
    minorGrid: '#f1f5f9',
    majorGrid: '#dbeafe',
    visible: '#0f172a',
    projection: '#94a3b8',
    hidden: '#334155',
    center: '#0284c7',
    selected: '#ea580c',
    hover: '#0f62fe',
    dimColor: '#0369a1',
    labelColor: '#0f172a',
    snapColor: '#16a34a',
    guideColor: '#0284c7',
    previewColor: '#0f62fe'
  };
}

function applyLineStyle(ctx, style, zoom, pal, isSelected, isHover, isPreview) {
  if (isPreview) {
    ctx.strokeStyle = pal.previewColor;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 4]);
    return;
  }
  if (isSelected) {
    ctx.strokeStyle = pal.selected;
    ctx.lineWidth = 2.8;
    ctx.setLineDash(style === 'hidden' ? [6, 4] : style === 'center' ? [12, 4, 3, 4] : []);
    return;
  }
  if (isHover) {
    ctx.strokeStyle = pal.hover;
    ctx.lineWidth = 2.4;
    ctx.setLineDash(style === 'hidden' ? [6, 4] : style === 'center' ? [12, 4, 3, 4] : []);
    return;
  }

  switch (style) {
    case 'projection':
      ctx.strokeStyle = pal.projection;
      ctx.lineWidth = Math.max(0.85, 0.2 * zoom * 0.65);
      ctx.setLineDash([]);
      break;
    case 'hidden':
      ctx.strokeStyle = pal.hidden;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      break;
    case 'center':
      ctx.strokeStyle = pal.center;
      ctx.lineWidth = 1.3;
      ctx.setLineDash([14, 4, 3, 4]);
      break;
    case 'visible':
    default:
      ctx.strokeStyle = pal.visible;
      ctx.lineWidth = Math.max(1.8, Math.min(3.2, 0.52 * zoom * 0.7));
      ctx.setLineDash([]);
      break;
  }
}

function drawArrowhead(ctx, x, y, angle, size = 7) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - size * Math.cos(angle - 0.32), y - size * Math.sin(angle - 0.32));
  ctx.lineTo(x - size * Math.cos(angle + 0.32), y - size * Math.sin(angle + 0.32));
  ctx.closePath();
  ctx.fill();
}

export function renderCanvas(ctx, width, height, state) {
  const { view, entities, selectedIds, hoverId, previewEntities, snapResult, viewOptions, isBlueprint } = state;
  const pal = getPalette(isBlueprint);

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = pal.canvasBg;
  ctx.fillRect(0, 0, width, height);

  // Sheet rectangle (0,0 to 297,210 in world mm)
  const topLeft = worldToScreen({ x: 0, y: SHEET_HEIGHT }, view);
  const botRight = worldToScreen({ x: SHEET_WIDTH, y: 0 }, view);
  const sheetW = botRight.x - topLeft.x;
  const sheetH = botRight.y - topLeft.y;

  if (viewOptions.showSheet) {
    ctx.save();
    ctx.shadowColor = pal.sheetShadow;
    ctx.shadowBlur = 18;
    ctx.fillStyle = pal.sheetBg;
    ctx.fillRect(topLeft.x, topLeft.y, sheetW, sheetH);
    ctx.restore();
  } else {
    ctx.fillStyle = pal.sheetBg;
    ctx.fillRect(0, 0, width, height);
  }

  // Grid
  if (viewOptions.showGrid) {
    const step = viewOptions.gridSpacing || 10;
    const minW = screenToWorld(0, height, view);
    const maxW = screenToWorld(width, 0, view);
    const startX = Math.floor(minW.x / step) * step;
    const endX = Math.ceil(maxW.x / step) * step;
    const startY = Math.floor(minW.y / step) * step;
    const endY = Math.ceil(maxW.y / step) * step;

    ctx.lineWidth = 1;
    ctx.setLineDash([]);

    for (let x = startX; x <= endX; x += step) {
      const sx = worldToScreen({ x, y: 0 }, view).x;
      ctx.strokeStyle = Math.round(x) % (step * 5) === 0 ? pal.majorGrid : pal.minorGrid;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
      ctx.stroke();
    }
    for (let y = startY; y <= endY; y += step) {
      const sy = worldToScreen({ x: 0, y }, view).y;
      ctx.strokeStyle = Math.round(y) % (step * 5) === 0 ? pal.majorGrid : pal.minorGrid;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
      ctx.stroke();
    }
  }

  // Sheet Border & CAEG Title Block
  if (viewOptions.showSheet) {
    ctx.strokeStyle = pal.sheetBorder;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([]);
    ctx.strokeRect(topLeft.x, topLeft.y, sheetW, sheetH);

    // Inner drafting margin (5 mm)
    const mTL = worldToScreen({ x: 5, y: SHEET_HEIGHT - 5 }, view);
    const mBR = worldToScreen({ x: SHEET_WIDTH - 5, y: 5 }, view);
    ctx.lineWidth = 0.8;
    ctx.strokeRect(mTL.x, mTL.y, mBR.x - mTL.x, mBR.y - mTL.y);

    // Compact Title Block at bottom-right
    const tbTL = worldToScreen({ x: SHEET_WIDTH - 85, y: 20 }, view);
    const tbBR = worldToScreen({ x: SHEET_WIDTH - 5, y: 5 }, view);
    const tbW = tbBR.x - tbTL.x;
    const tbH = tbBR.y - tbTL.y;
    ctx.strokeRect(tbTL.x, tbTL.y, tbW, tbH);
    ctx.save();
    ctx.beginPath();
    ctx.rect(tbTL.x, tbTL.y, tbW, tbH);
    ctx.clip();
    ctx.fillStyle = pal.projection;
    ctx.font = `${Math.max(5.5, Math.min(11, tbW * 0.042))}px Segoe UI, sans-serif`;
    ctx.fillText('SOLID EDGE 2D DRAFTING · 1:1 (mm)', tbTL.x + 4, tbTL.y + tbH * 0.48);
    ctx.fillText('1st Angle Projection (ISO-E)', tbTL.x + 4, tbTL.y + tbH * 0.82);
    ctx.restore();
  }

  // Origin Axes
  if (viewOptions.showOrigin) {
    const o = worldToScreen({ x: 0, y: 0 }, view);
    ctx.save();
    ctx.setLineDash([]);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(o.x, o.y);
    ctx.lineTo(o.x + 28, o.y);
    ctx.stroke();
    ctx.strokeStyle = '#22c55e';
    ctx.beginPath();
    ctx.moveTo(o.x, o.y);
    ctx.lineTo(o.x, o.y - 28);
    ctx.stroke();
    ctx.restore();
  }

  // Helper to draw a single entity
  const drawEntity = (ent, isPreview = false) => {
    const isSel = selectedIds.has(ent.id);
    const isHov = ent.id === hoverId;

    if (ent.type === 'line') {
      const a = worldToScreen({ x: ent.x1, y: ent.y1 }, view);
      const b = worldToScreen({ x: ent.x2, y: ent.y2 }, view);
      ctx.save();
      applyLineStyle(ctx, ent.style, view.zoom, pal, isSel, isHov, isPreview);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (ent.type === 'circle') {
      const c = worldToScreen({ x: ent.cx, y: ent.cy }, view);
      ctx.save();
      applyLineStyle(ctx, ent.style, view.zoom, pal, isSel, isHov, isPreview);
      ctx.beginPath();
      ctx.arc(c.x, c.y, ent.r * view.zoom, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (ent.type === 'arc') {
      const c = worldToScreen({ x: ent.cx, y: ent.cy }, view);
      // Canvas Y is flipped relative to world Y, so world CCW angle `a` maps to canvas angle `-a` with anticlockwise = true
      ctx.save();
      applyLineStyle(ctx, ent.style, view.zoom, pal, isSel, isHov, isPreview);
      ctx.beginPath();
      ctx.arc(c.x, c.y, ent.r * view.zoom, -ent.startAngle, -ent.endAngle, true);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (ent.type === 'point') {
      const p = worldToScreen(ent, view);
      ctx.save();
      ctx.strokeStyle = isSel ? pal.selected : isHov ? pal.hover : pal.visible;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(p.x - 4, p.y - 4);
      ctx.lineTo(p.x + 4, p.y + 4);
      ctx.moveTo(p.x + 4, p.y - 4);
      ctx.lineTo(p.x - 4, p.y + 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fill();
      ctx.restore();
      return;
    }

    if (ent.type === 'label') {
      const p = worldToScreen(ent, view);
      ctx.save();
      ctx.fillStyle = isSel ? pal.selected : isHov ? pal.hover : pal.labelColor;
      ctx.font = `600 ${Math.max(11, Math.min(18, view.zoom * 3.8))}px Segoe UI, sans-serif`;
      ctx.fillText(ent.text, p.x, p.y);
      ctx.restore();
      return;
    }

    if (ent.type === 'dimension' && viewOptions.showDims) {
      ctx.save();
      const color = isSel ? pal.selected : isHov ? pal.hover : pal.dimColor;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([]);
      ctx.font = `600 ${Math.max(10, Math.min(14, view.zoom * 3.1))}px Consolas, monospace`;

      if (ent.dimType === 'linear') {
        const { dimA, dimB, len } = getLinearDimGeometry(ent);
        const s1 = worldToScreen({ x: ent.x1, y: ent.y1 }, view);
        const s2 = worldToScreen({ x: ent.x2, y: ent.y2 }, view);
        const d1 = worldToScreen(dimA, view);
        const d2 = worldToScreen(dimB, view);

        // Extension lines
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        ctx.moveTo(s1.x, s1.y);
        ctx.lineTo(d1.x, d1.y);
        ctx.moveTo(s2.x, s2.y);
        ctx.lineTo(d2.x, d2.y);
        ctx.stroke();

        // Dimension line
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.moveTo(d1.x, d1.y);
        ctx.lineTo(d2.x, d2.y);
        ctx.stroke();

        const ang = Math.atan2(d2.y - d1.y, d2.x - d1.x);
        drawArrowhead(ctx, d1.x, d1.y, ang + Math.PI, 6.5);
        drawArrowhead(ctx, d2.x, d2.y, ang, 6.5);

        const mx = (d1.x + d2.x) / 2;
        const my = (d1.y + d2.y) / 2;
        const txt = `${len.toFixed(1)} mm`;
        const w = ctx.measureText(txt).width;
        ctx.fillStyle = pal.sheetBg;
        ctx.fillRect(mx - w / 2 - 3, my - 8, w + 6, 15);
        ctx.fillStyle = color;
        ctx.fillText(txt, mx - w / 2, my + 4);
      } else if (ent.dimType === 'radius') {
        const c = worldToScreen({ x: ent.cx, y: ent.cy }, view);
        const edge = worldToScreen(
          { x: ent.cx + ent.r * Math.cos(ent.angle), y: ent.cy + ent.r * Math.sin(ent.angle) },
          view
        );
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(edge.x, edge.y);
        ctx.stroke();
        const ang = Math.atan2(edge.y - c.y, edge.x - c.x);
        drawArrowhead(ctx, edge.x, edge.y, ang, 6.5);
        const txt = `R${ent.r.toFixed(1)} (Ø${(ent.r * 2).toFixed(1)})`;
        ctx.fillText(txt, edge.x + 6, edge.y - 4);
      } else if (ent.dimType === 'angle') {
        const c = worldToScreen({ x: ent.vx, y: ent.vy }, view);
        const rPx = ent.r * view.zoom;
        const a1 = normAngle(ent.a1);
        const a2 = normAngle(ent.a2);
        let diff = normAngle(a2 - a1);
        let start = a1;
        let end = a2;
        if (diff > Math.PI) {
          start = a2;
          end = a1;
          diff = Math.PI * 2 - diff;
        }
        ctx.beginPath();
        ctx.arc(c.x, c.y, rPx, -start, -end, true);
        ctx.stroke();
        const mid = start + diff / 2;
        const labelPt = worldToScreen(
          { x: ent.vx + (ent.r + 6) * Math.cos(mid), y: ent.vy + (ent.r + 6) * Math.sin(mid) },
          view
        );
        ctx.fillText(`${((diff * 180) / Math.PI).toFixed(1)}°`, labelPt.x - 10, labelPt.y + 4);
      }
      ctx.restore();
    }
  };

  for (const ent of entities) {
    drawEntity(ent, false);
  }
  for (const ent of previewEntities) {
    drawEntity(ent, true);
  }

  // Selection Endpoint Handles (when 1 entity selected in Select mode)
  if (selectedIds.size === 1) {
    const sel = entities.find((e) => selectedIds.has(e.id));
    if (sel && sel.type === 'line') {
      ctx.save();
      ctx.fillStyle = pal.selected;
      for (const p of [
        worldToScreen({ x: sel.x1, y: sel.y1 }, view),
        worldToScreen({ x: sel.x2, y: sel.y2 }, view)
      ]) {
        ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
      }
      ctx.restore();
    }
  }

  // IntelliSketch Alignment Guides & Snap Indicator
  if (snapResult) {
    if (snapResult.guides) {
      ctx.save();
      ctx.strokeStyle = pal.guideColor;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      for (const g of snapResult.guides) {
        const a = worldToScreen(g.from, view);
        const b = worldToScreen(g.to, view);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (snapResult.kind && snapResult.kind !== 'Grid') {
      const sp = worldToScreen(snapResult.point, view);
      ctx.save();
      ctx.strokeStyle = pal.snapColor;
      ctx.lineWidth = 2;
      ctx.setLineDash([]);
      if (snapResult.kind === 'Endpoint') {
        ctx.strokeRect(sp.x - 5, sp.y - 5, 10, 10);
      } else if (snapResult.kind === 'Midpoint') {
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y - 6);
        ctx.lineTo(sp.x - 5, sp.y + 4);
        ctx.lineTo(sp.x + 5, sp.y + 4);
        ctx.closePath();
        ctx.stroke();
      } else if (snapResult.kind === 'Center') {
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (snapResult.kind === 'Intersection') {
        ctx.beginPath();
        ctx.moveTo(sp.x - 5, sp.y - 5);
        ctx.lineTo(sp.x + 5, sp.y + 5);
        ctx.moveTo(sp.x + 5, sp.y - 5);
        ctx.lineTo(sp.x - 5, sp.y + 5);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

export function exportEntitiesToSVG(entities, isBlueprint = false) {
  const pal = getPalette(isBlueprint);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const strokeFor = (style) => {
    switch (style) {
      case 'projection':
        return `stroke="${pal.projection}" stroke-width="0.25"`;
      case 'hidden':
        return `stroke="${pal.hidden}" stroke-width="0.4" stroke-dasharray="2.2,1.5"`;
      case 'center':
        return `stroke="${pal.center}" stroke-width="0.35" stroke-dasharray="4,1.2,1,1.2"`;
      default:
        return `stroke="${pal.visible}" stroke-width="0.6"`;
    }
  };
  const fy = (y) => (SHEET_HEIGHT - y).toFixed(3);
  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SHEET_WIDTH} ${SHEET_HEIGHT}" width="${SHEET_WIDTH}mm" height="${SHEET_HEIGHT}mm">`,
    `<rect x="0" y="0" width="${SHEET_WIDTH}" height="${SHEET_HEIGHT}" fill="${pal.sheetBg}" stroke="${pal.sheetBorder}" stroke-width="0.4"/>`
  ];

  for (const e of entities) {
    if (e.type === 'line') {
      lines.push(
        `<line x1="${e.x1.toFixed(3)}" y1="${fy(e.y1)}" x2="${e.x2.toFixed(3)}" y2="${fy(e.y2)}" ${strokeFor(e.style)} stroke-linecap="round"/>`
      );
    } else if (e.type === 'circle') {
      lines.push(
        `<circle cx="${e.cx.toFixed(3)}" cy="${fy(e.cy)}" r="${e.r.toFixed(3)}" fill="none" ${strokeFor(e.style)}/>`
      );
    } else if (e.type === 'arc') {
      const sx = e.cx + e.r * Math.cos(e.startAngle);
      const sy = e.cy + e.r * Math.sin(e.startAngle);
      const ex = e.cx + e.r * Math.cos(e.endAngle);
      const ey = e.cy + e.r * Math.sin(e.endAngle);
      const diff = normAngle(e.endAngle - e.startAngle);
      const largeArc = diff > Math.PI ? 1 : 0;
      lines.push(
        `<path d="M ${sx.toFixed(3)} ${fy(sy)} A ${e.r.toFixed(3)} ${e.r.toFixed(3)} 0 ${largeArc} 0 ${ex.toFixed(3)} ${fy(ey)}" fill="none" ${strokeFor(e.style)}/>`
      );
    } else if (e.type === 'label') {
      lines.push(
        `<text x="${e.x.toFixed(3)}" y="${fy(e.y)}" fill="${pal.labelColor}" font-family="Segoe UI, sans-serif" font-size="4">${esc(e.text)}</text>`
      );
    } else if (e.type === 'dimension' && e.dimType === 'linear') {
      const { dimA, dimB, len } = getLinearDimGeometry(e);
      const mx = (dimA.x + dimB.x) / 2;
      const my = (dimA.y + dimB.y) / 2;
      lines.push(
        `<line x1="${e.x1.toFixed(3)}" y1="${fy(e.y1)}" x2="${dimA.x.toFixed(3)}" y2="${fy(dimA.y)}" stroke="${pal.dimColor}" stroke-width="0.25"/>`,
        `<line x1="${e.x2.toFixed(3)}" y1="${fy(e.y2)}" x2="${dimB.x.toFixed(3)}" y2="${fy(dimB.y)}" stroke="${pal.dimColor}" stroke-width="0.25"/>`,
        `<line x1="${dimA.x.toFixed(3)}" y1="${fy(dimA.y)}" x2="${dimB.x.toFixed(3)}" y2="${fy(dimB.y)}" stroke="${pal.dimColor}" stroke-width="0.3"/>`,
        `<text x="${mx.toFixed(3)}" y="${fy(my)}" fill="${pal.dimColor}" font-family="Consolas, monospace" font-size="3.5" text-anchor="middle">${len.toFixed(1)} mm</text>`
      );
    }
  }
  lines.push('</svg>');
  return lines.join('\n');
}
