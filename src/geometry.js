// Core 2D CAD Geometry, Intersection, Trim/Extend, Fillet/Chamfer, and IntelliSketch Engine

export const EPS = 1e-6;

let nextEntitySeq = 1;
export function genId(prefix = 'ent') {
  return `${prefix}_${Date.now().toString(36)}_${nextEntitySeq++}`;
}

export function dist(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function radToDeg(r) {
  return (r * 180) / Math.PI;
}

export function degToRad(d) {
  return (d * Math.PI) / 180;
}

export function normAngle(rad) {
  let a = rad % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a;
}

export function angleBetweenCCW(start, end, test) {
  const s = normAngle(start);
  const e = normAngle(end);
  const t = normAngle(test);
  if (s <= e) return t >= s - EPS && t <= e + EPS;
  return t >= s - EPS || t <= e + EPS;
}

export function projectPointToLine(pt, l) {
  const dx = l.x2 - l.x1;
  const dy = l.y2 - l.y1;
  const len2 = dx * dx + dy * dy;
  if (len2 < EPS) return { x: l.x1, y: l.y1, t: 0, dist: dist(pt, { x: l.x1, y: l.y1 }) };
  const t = ((pt.x - l.x1) * dx + (pt.y - l.y1) * dy) / len2;
  const proj = { x: l.x1 + t * dx, y: l.y1 + t * dy };
  return { ...proj, t, dist: dist(pt, proj) };
}

export function pointToSegmentDist(pt, l) {
  const p = projectPointToLine(pt, l);
  const tc = clamp(p.t, 0, 1);
  const cx = l.x1 + tc * (l.x2 - l.x1);
  const cy = l.y1 + tc * (l.y2 - l.y1);
  return Math.hypot(pt.x - cx, pt.y - cy);
}

export function lineLineIntersection(l1, l2, segOnly1 = true, segOnly2 = true) {
  const x1 = l1.x1, y1 = l1.y1, x2 = l1.x2, y2 = l1.y2;
  const x3 = l2.x1, y3 = l2.y1, x4 = l2.x2, y4 = l2.y2;
  const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(denom) < EPS) return null;
  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
  const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / denom;
  if (segOnly1 && (t < -EPS || t > 1 + EPS)) return null;
  if (segOnly2 && (u < -EPS || u > 1 + EPS)) return null;
  return {
    x: x1 + t * (x2 - x1),
    y: y1 + t * (y2 - y1),
    t,
    u
  };
}

export function lineCircleIntersection(l, c, segOnly = true) {
  const dx = l.x2 - l.x1;
  const dy = l.y2 - l.y1;
  const fx = l.x1 - c.cx;
  const fy = l.y1 - c.cy;
  const a = dx * dx + dy * dy;
  if (a < EPS) return [];
  const b = 2 * (fx * dx + fy * dy);
  const cc = fx * fx + fy * fy - c.r * c.r;
  let disc = b * b - 4 * a * cc;
  if (disc < -EPS) return [];
  disc = Math.max(0, disc);
  const sqrtD = Math.sqrt(disc);
  const ts = sqrtD < EPS ? [-b / (2 * a)] : [(-b - sqrtD) / (2 * a), (-b + sqrtD) / (2 * a)];
  const hits = [];
  for (const t of ts) {
    if (segOnly && (t < -EPS || t > 1 + EPS)) continue;
    const pt = { x: l.x1 + t * dx, y: l.y1 + t * dy, t };
    if (c.type === 'arc') {
      const ang = Math.atan2(pt.y - c.cy, pt.x - c.cx);
      if (!angleBetweenCCW(c.startAngle, c.endAngle, ang)) continue;
    }
    hits.push(pt);
  }
  return hits;
}

export function circleCircleIntersection(c1, c2) {
  const dx = c2.cx - c1.cx;
  const dy = c2.cy - c1.cy;
  const d = Math.hypot(dx, dy);
  if (d < EPS || d > c1.r + c2.r + EPS || d < Math.abs(c1.r - c2.r) - EPS) return [];
  const a = (c1.r * c1.r - c2.r * c2.r + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, c1.r * c1.r - a * a));
  const xm = c1.cx + (a * dx) / d;
  const ym = c1.cy + (a * dy) / d;
  const candidates =
    h < EPS
      ? [{ x: xm, y: ym }]
      : [
          { x: xm + (h * dy) / d, y: ym - (h * dx) / d },
          { x: xm - (h * dy) / d, y: ym + (h * dx) / d }
        ];
  return candidates.filter((pt) => {
    if (c1.type === 'arc' && !angleBetweenCCW(c1.startAngle, c1.endAngle, Math.atan2(pt.y - c1.cy, pt.x - c1.cx))) {
      return false;
    }
    if (c2.type === 'arc' && !angleBetweenCCW(c2.startAngle, c2.endAngle, Math.atan2(pt.y - c2.cy, pt.x - c2.cx))) {
      return false;
    }
    return true;
  });
}

export function circleFrom3Points(p1, p2, p3) {
  const d = 2 * (p1.x * (p2.y - p3.y) + p2.x * (p3.y - p1.y) + p3.x * (p1.y - p2.y));
  if (Math.abs(d) < EPS) return null;
  const p1s = p1.x * p1.x + p1.y * p1.y;
  const p2s = p2.x * p2.x + p2.y * p2.y;
  const p3s = p3.x * p3.x + p3.y * p3.y;
  const cx = (p1s * (p2.y - p3.y) + p2s * (p3.y - p1.y) + p3s * (p1.y - p2.y)) / d;
  const cy = (p1s * (p3.x - p2.x) + p2s * (p1.x - p3.x) + p3s * (p2.x - p1.x)) / d;
  const r = Math.hypot(p1.x - cx, p1.y - cy);
  return { cx, cy, r };
}

export function arcFrom3Points(p1, p2, p3) {
  const c = circleFrom3Points(p1, p2, p3);
  if (!c) return null;
  const a1 = normAngle(Math.atan2(p1.y - c.cy, p1.x - c.cx));
  const a2 = normAngle(Math.atan2(p2.y - c.cy, p2.x - c.cx));
  const a3 = normAngle(Math.atan2(p3.y - c.cy, p3.x - c.cx));
  // Check if p2 lies on CCW arc from a1 -> a3
  if (angleBetweenCCW(a1, a3, a2)) {
    return { ...c, startAngle: a1, endAngle: a3 };
  }
  return { ...c, startAngle: a3, endAngle: a1 };
}

export function getEntityEndpoints(ent) {
  if (ent.type === 'line') {
    return [
      { x: ent.x1, y: ent.y1 },
      { x: ent.x2, y: ent.y2 }
    ];
  }
  if (ent.type === 'arc') {
    return [
      { x: ent.cx + ent.r * Math.cos(ent.startAngle), y: ent.cy + ent.r * Math.sin(ent.startAngle) },
      { x: ent.cx + ent.r * Math.cos(ent.endAngle), y: ent.cy + ent.r * Math.sin(ent.endAngle) }
    ];
  }
  if (ent.type === 'point') {
    return [{ x: ent.x, y: ent.y }];
  }
  return [];
}

export function getEntityMidpoints(ent) {
  if (ent.type === 'line') {
    return [{ x: (ent.x1 + ent.x2) / 2, y: (ent.y1 + ent.y2) / 2 }];
  }
  if (ent.type === 'arc') {
    const s = normAngle(ent.startAngle);
    const e = normAngle(ent.endAngle);
    const span = e >= s ? e - s : Math.PI * 2 - s + e;
    const mid = s + span / 2;
    return [{ x: ent.cx + ent.r * Math.cos(mid), y: ent.cy + ent.r * Math.sin(mid) }];
  }
  return [];
}

export function getEntityCenters(ent) {
  if (ent.type === 'circle' || ent.type === 'arc') {
    return [{ x: ent.cx, y: ent.cy }];
  }
  return [];
}

export function intersectionsBetween(a, b) {
  if (a.type === 'line' && b.type === 'line') {
    const hit = lineLineIntersection(a, b, true, true);
    return hit ? [hit] : [];
  }
  if (a.type === 'line' && (b.type === 'circle' || b.type === 'arc')) {
    return lineCircleIntersection(a, b, true);
  }
  if ((a.type === 'circle' || a.type === 'arc') && b.type === 'line') {
    return lineCircleIntersection(b, a, true);
  }
  if ((a.type === 'circle' || a.type === 'arc') && (b.type === 'circle' || b.type === 'arc')) {
    return circleCircleIntersection(a, b);
  }
  return [];
}

export function hitTestEntity(ent, pt, tol) {
  if (ent.type === 'line') {
    return pointToSegmentDist(pt, ent) <= tol;
  }
  if (ent.type === 'circle') {
    return Math.abs(Math.hypot(pt.x - ent.cx, pt.y - ent.cy) - ent.r) <= tol;
  }
  if (ent.type === 'arc') {
    const d = Math.abs(Math.hypot(pt.x - ent.cx, pt.y - ent.cy) - ent.r);
    if (d > tol) return false;
    const ang = Math.atan2(pt.y - ent.cy, pt.x - ent.cx);
    return angleBetweenCCW(ent.startAngle, ent.endAngle, ang);
  }
  if (ent.type === 'point') {
    return Math.hypot(pt.x - ent.x, pt.y - ent.y) <= tol * 1.4;
  }
  if (ent.type === 'label') {
    return Math.abs(pt.x - ent.x) <= tol * 3.5 && Math.abs(pt.y - ent.y) <= tol * 2.2;
  }
  if (ent.type === 'dimension') {
    if (ent.dimType === 'linear') {
      const { dimA, dimB } = getLinearDimGeometry(ent);
      return pointToSegmentDist(pt, { x1: dimA.x, y1: dimA.y, x2: dimB.x, y2: dimB.y }) <= tol * 1.5;
    }
    if (ent.dimType === 'radius') {
      const px = ent.cx + ent.r * Math.cos(ent.angle);
      const py = ent.cy + ent.r * Math.sin(ent.angle);
      return pointToSegmentDist(pt, { x1: ent.cx, y1: ent.cy, x2: px, y2: py }) <= tol * 1.5;
    }
    if (ent.dimType === 'angle') {
      const d = Math.abs(Math.hypot(pt.x - ent.vx, pt.y - ent.vy) - ent.r);
      return d <= tol * 1.6;
    }
  }
  return false;
}

export function getLinearDimGeometry(dim) {
  const dx = dim.x2 - dim.x1;
  const dy = dim.y2 - dim.y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const off = dim.offset ?? 10;
  return {
    dimA: { x: dim.x1 + nx * off, y: dim.y1 + ny * off },
    dimB: { x: dim.x2 + nx * off, y: dim.y2 + ny * off },
    nx,
    ny,
    len
  };
}

// IntelliSketch snap engine
export function findBestSnap(worldPt, entities, snapCfg, zoomPxPerMm, anchorPt = null) {
  const tol = 10 / zoomPxPerMm;
  let best = null;
  let bestScore = Infinity;

  const consider = (pt, kind, priorityBias = 0) => {
    const d = dist(worldPt, pt);
    if (d <= tol && d + priorityBias < bestScore) {
      bestScore = d + priorityBias;
      best = { x: pt.x, y: pt.y, kind };
    }
  };

  const geomEntities = entities.filter(
    (e) => e.type === 'line' || e.type === 'circle' || e.type === 'arc' || e.type === 'point'
  );

  if (snapCfg.endpoint) {
    for (const ent of geomEntities) {
      for (const p of getEntityEndpoints(ent)) {
        consider(p, 'Endpoint', 0);
      }
    }
  }

  if (snapCfg.midpoint) {
    for (const ent of geomEntities) {
      for (const p of getEntityMidpoints(ent)) {
        consider(p, 'Midpoint', 0.2);
      }
    }
  }

  if (snapCfg.center) {
    for (const ent of geomEntities) {
      for (const p of getEntityCenters(ent)) {
        consider(p, 'Center', 0.2);
      }
    }
  }

  if (snapCfg.intersection) {
    for (let i = 0; i < geomEntities.length; i++) {
      for (let j = i + 1; j < geomEntities.length; j++) {
        const hits = intersectionsBetween(geomEntities[i], geomEntities[j]);
        for (const p of hits) {
          consider(p, 'Intersection', 0.1);
        }
      }
    }
  }

  // Track Horizontal / Vertical IntelliSketch alignment guides from anchorPt or nearby vertices
  const guides = [];
  if (!best && snapCfg.ortho && anchorPt) {
    const dx = Math.abs(worldPt.x - anchorPt.x);
    const dy = Math.abs(worldPt.y - anchorPt.y);
    const guideTol = 7 / zoomPxPerMm;
    if (dy <= guideTol && dx > guideTol) {
      best = { x: worldPt.x, y: anchorPt.y, kind: 'Horizontal' };
      guides.push({ type: 'horizontal', from: anchorPt, to: best });
    } else if (dx <= guideTol && dy > guideTol) {
      best = { x: anchorPt.x, y: worldPt.y, kind: 'Vertical' };
      guides.push({ type: 'vertical', from: anchorPt, to: best });
    }
  }

  if (!best && snapCfg.grid) {
    const step = snapCfg.gridSpacing || 10;
    const gx = Math.round(worldPt.x / step) * step;
    const gy = Math.round(worldPt.y / step) * step;
    best = { x: gx, y: gy, kind: 'Grid' };
  }

  return {
    point: best ? { x: best.x, y: best.y } : { x: worldPt.x, y: worldPt.y },
    kind: best ? best.kind : null,
    guides
  };
}

// Trim tool: returns { removeId, add: [...] } or null
export function trimEntityAtPoint(target, clickPt, allEntities) {
  const others = allEntities.filter((e) => e.id !== target.id && (e.type === 'line' || e.type === 'circle' || e.type === 'arc'));

  if (target.type === 'line') {
    const ts = [0, 1];
    for (const o of others) {
      const hits = intersectionsBetween(target, o);
      for (const h of hits) {
        const proj = projectPointToLine(h, target);
        if (proj.t > EPS && proj.t < 1 - EPS) ts.push(proj.t);
      }
    }
    ts.sort((a, b) => a - b);
    // Deduplicate
    const uniq = [];
    for (const t of ts) {
      if (!uniq.length || t - uniq[uniq.length - 1] > 1e-4) uniq.push(t);
    }
    if (uniq.length <= 2) return null; // No interior intersection to trim against

    const clickT = clamp(projectPointToLine(clickPt, target).t, 0, 1);
    let segIdx = uniq.length - 2;
    for (let i = 0; i < uniq.length - 1; i++) {
      if (clickT >= uniq[i] - EPS && clickT <= uniq[i + 1] + EPS) {
        segIdx = i;
        break;
      }
    }
    const add = [];
    for (let i = 0; i < uniq.length - 1; i++) {
      if (i === segIdx) continue;
      const tA = uniq[i], tB = uniq[i + 1];
      if (tB - tA < 1e-4) continue;
      add.push({
        id: genId('line'),
        type: 'line',
        x1: target.x1 + tA * (target.x2 - target.x1),
        y1: target.y1 + tA * (target.y2 - target.y1),
        x2: target.x1 + tB * (target.x2 - target.x1),
        y2: target.y1 + tB * (target.y2 - target.y1),
        style: target.style
      });
    }
    return { removeId: target.id, add };
  }

  if (target.type === 'circle') {
    const angles = [];
    for (const o of others) {
      for (const h of intersectionsBetween(target, o)) {
        angles.push(normAngle(Math.atan2(h.y - target.cy, h.x - target.cx)));
      }
    }
    angles.sort((a, b) => a - b);
    const uniq = [];
    for (const a of angles) {
      if (!uniq.length || a - uniq[uniq.length - 1] > 1e-4) uniq.push(a);
    }
    if (uniq.length < 2) return null;
    const clickA = normAngle(Math.atan2(clickPt.y - target.cy, clickPt.x - target.cx));
    // Find interval [uniq[i], uniq[(i+1)%n]] containing clickA
    let hitSeg = -1;
    for (let i = 0; i < uniq.length; i++) {
      const a1 = uniq[i];
      const a2 = uniq[(i + 1) % uniq.length];
      if (angleBetweenCCW(a1, a2, clickA)) {
        hitSeg = i;
        break;
      }
    }
    if (hitSeg === -1) return null;
    // Merge remaining segments into a single arc from uniq[(hitSeg+1)%n] to uniq[hitSeg]
    const startAngle = uniq[(hitSeg + 1) % uniq.length];
    const endAngle = uniq[hitSeg];
    return {
      removeId: target.id,
      add: [
        {
          id: genId('arc'),
          type: 'arc',
          cx: target.cx,
          cy: target.cy,
          r: target.r,
          startAngle,
          endAngle,
          style: target.style
        }
      ]
    };
  }

  if (target.type === 'arc') {
    const s = normAngle(target.startAngle);
    const e = normAngle(target.endAngle);
    const span = e >= s ? e - s : Math.PI * 2 - s + e;
    const rel = (ang) => {
      let d = normAngle(ang) - s;
      if (d < 0) d += Math.PI * 2;
      return d;
    };
    const pts = [0, span];
    for (const o of others) {
      for (const h of intersectionsBetween(target, o)) {
        const rAng = rel(Math.atan2(h.y - target.cy, h.x - target.cx));
        if (rAng > 1e-4 && rAng < span - 1e-4) pts.push(rAng);
      }
    }
    pts.sort((a, b) => a - b);
    const uniq = [];
    for (const p of pts) {
      if (!uniq.length || p - uniq[uniq.length - 1] > 1e-4) uniq.push(p);
    }
    if (uniq.length <= 2) return null;
    const clickRel = clamp(rel(Math.atan2(clickPt.y - target.cy, clickPt.x - target.cx)), 0, span);
    let hitSeg = 0;
    for (let i = 0; i < uniq.length - 1; i++) {
      if (clickRel >= uniq[i] - EPS && clickRel <= uniq[i + 1] + EPS) {
        hitSeg = i;
        break;
      }
    }
    const add = [];
    for (let i = 0; i < uniq.length - 1; i++) {
      if (i === hitSeg) continue;
      add.push({
        id: genId('arc'),
        type: 'arc',
        cx: target.cx,
        cy: target.cy,
        r: target.r,
        startAngle: normAngle(s + uniq[i]),
        endAngle: normAngle(s + uniq[i + 1]),
        style: target.style
      });
    }
    return { removeId: target.id, add };
  }

  return null;
}

// Extend line endpoint closest to clickPt to nearest boundary intersection
export function extendLineAtPoint(target, clickPt, allEntities) {
  if (target.type !== 'line') return null;
  const d1 = dist(clickPt, { x: target.x1, y: target.y1 });
  const d2 = dist(clickPt, { x: target.x2, y: target.y2 });
  const extendEnd = d2 <= d1; // extend x2,y2 if true, else x1,y1
  const dx = target.x2 - target.x1;
  const dy = target.y2 - target.y1;
  const len = Math.hypot(dx, dy);
  if (len < EPS) return null;

  let bestT = extendEnd ? Infinity : -Infinity;
  let bestPt = null;

  for (const o of allEntities) {
    if (o.id === target.id) continue;
    if (o.type === 'line') {
      const hit = lineLineIntersection(target, o, false, true);
      if (!hit) continue;
      if (extendEnd && hit.t > 1 + 1e-4 && hit.t < bestT) {
        bestT = hit.t;
        bestPt = hit;
      } else if (!extendEnd && hit.t < -1e-4 && hit.t > bestT) {
        bestT = hit.t;
        bestPt = hit;
      }
    } else if (o.type === 'circle' || o.type === 'arc') {
      const hits = lineCircleIntersection(target, o, false);
      for (const hit of hits) {
        if (extendEnd && hit.t > 1 + 1e-4 && hit.t < bestT) {
          bestT = hit.t;
          bestPt = hit;
        } else if (!extendEnd && hit.t < -1e-4 && hit.t > bestT) {
          bestT = hit.t;
          bestPt = hit;
        }
      }
    }
  }

  if (!bestPt) return null;
  return extendEnd
    ? { ...target, x2: bestPt.x, y2: bestPt.y }
    : { ...target, x1: bestPt.x, y1: bestPt.y };
}

// Compute Fillet between two intersecting (or extendable) lines
export function computeFillet(l1, l2, radius) {
  const inter = lineLineIntersection(l1, l2, false, false);
  if (!inter || radius <= 0) return null;

  // Pick direction from intersection toward the longer / farther end of each line
  const pickDir = (l) => {
    const dA = Math.hypot(l.x1 - inter.x, l.y1 - inter.y);
    const dB = Math.hypot(l.x2 - inter.x, l.y2 - inter.y);
    const far = dA >= dB ? { x: l.x1, y: l.y1 } : { x: l.x2, y: l.y2 };
    const len = Math.hypot(far.x - inter.x, far.y - inter.y);
    if (len < EPS) return null;
    return {
      ux: (far.x - inter.x) / len,
      uy: (far.y - inter.y) / len,
      far,
      farIs1: dA >= dB
    };
  };

  const v1 = pickDir(l1);
  const v2 = pickDir(l2);
  if (!v1 || !v2) return null;

  const dot = clamp(v1.ux * v2.ux + v1.uy * v2.uy, -1, 1);
  const theta = Math.acos(dot);
  if (theta < 1e-3 || Math.abs(theta - Math.PI) < 1e-3) return null;

  const tanDist = radius / Math.tan(theta / 2);
  const t1 = { x: inter.x + v1.ux * tanDist, y: inter.y + v1.uy * tanDist };
  const t2 = { x: inter.x + v2.ux * tanDist, y: inter.y + v2.uy * tanDist };

  // Bisector to center
  const bx = v1.ux + v2.ux;
  const by = v1.uy + v2.uy;
  const bLen = Math.hypot(bx, by);
  if (bLen < EPS) return null;
  const centerDist = radius / Math.sin(theta / 2);
  const cx = inter.x + (bx / bLen) * centerDist;
  const cy = inter.y + (by / bLen) * centerDist;

  // Midpoint on arc along -bisector from center
  const midPt = {
    x: cx - (bx / bLen) * radius,
    y: cy - (by / bLen) * radius
  };
  const arc = arcFrom3Points(t1, midPt, t2);
  if (!arc) return null;

  const newL1 = v1.farIs1
    ? { ...l1, x1: v1.far.x, y1: v1.far.y, x2: t1.x, y2: t1.y }
    : { ...l1, x1: t1.x, y1: t1.y, x2: v1.far.x, y2: v1.far.y };
  const newL2 = v2.farIs1
    ? { ...l2, x1: v2.far.x, y1: v2.far.y, x2: t2.x, y2: t2.y }
    : { ...l2, x1: t2.x, y1: t2.y, x2: v2.far.x, y2: v2.far.y };

  return {
    newL1,
    newL2,
    arc: { id: genId('arc'), type: 'arc', ...arc, style: l1.style }
  };
}

export function computeChamfer(l1, l2, setback) {
  const inter = lineLineIntersection(l1, l2, false, false);
  if (!inter || setback <= 0) return null;

  const pickDir = (l) => {
    const dA = Math.hypot(l.x1 - inter.x, l.y1 - inter.y);
    const dB = Math.hypot(l.x2 - inter.x, l.y2 - inter.y);
    const far = dA >= dB ? { x: l.x1, y: l.y1 } : { x: l.x2, y: l.y2 };
    const len = Math.hypot(far.x - inter.x, far.y - inter.y);
    if (len < EPS) return null;
    return { ux: (far.x - inter.x) / len, uy: (far.y - inter.y) / len, far, farIs1: dA >= dB };
  };

  const v1 = pickDir(l1);
  const v2 = pickDir(l2);
  if (!v1 || !v2) return null;

  const p1 = { x: inter.x + v1.ux * setback, y: inter.y + v1.uy * setback };
  const p2 = { x: inter.x + v2.ux * setback, y: inter.y + v2.uy * setback };

  const newL1 = v1.farIs1
    ? { ...l1, x1: v1.far.x, y1: v1.far.y, x2: p1.x, y2: p1.y }
    : { ...l1, x1: p1.x, y1: p1.y, x2: v1.far.x, y2: v1.far.y };
  const newL2 = v2.farIs1
    ? { ...l2, x1: v2.far.x, y1: v2.far.y, x2: p2.x, y2: p2.y }
    : { ...l2, x1: p2.x, y1: p2.y, x2: v2.far.x, y2: v2.far.y };

  return {
    newL1,
    newL2,
    chamferLine: { id: genId('line'), type: 'line', x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, style: l1.style }
  };
}

export function offsetEntity(ent, clickPt, distance) {
  if (ent.type === 'line') {
    const dx = ent.x2 - ent.x1;
    const dy = ent.y2 - ent.y1;
    const len = Math.hypot(dx, dy);
    if (len < EPS) return null;
    const nx = -dy / len;
    const ny = dx / len;
    const side = (clickPt.x - ent.x1) * nx + (clickPt.y - ent.y1) * ny >= 0 ? 1 : -1;
    return {
      id: genId('line'),
      type: 'line',
      x1: ent.x1 + nx * distance * side,
      y1: ent.y1 + ny * distance * side,
      x2: ent.x2 + nx * distance * side,
      y2: ent.y2 + ny * distance * side,
      style: ent.style
    };
  }
  if (ent.type === 'circle' || ent.type === 'arc') {
    const d = Math.hypot(clickPt.x - ent.cx, clickPt.y - ent.cy);
    const newR = d >= ent.r ? ent.r + distance : ent.r - distance;
    if (newR <= 0.5) return null;
    return {
      ...ent,
      id: genId(ent.type),
      r: newR
    };
  }
  return null;
}

export function mirrorPoint(pt, axis) {
  const dx = axis.x2 - axis.x1;
  const dy = axis.y2 - axis.y1;
  const len2 = dx * dx + dy * dy;
  if (len2 < EPS) return { ...pt };
  const t = ((pt.x - axis.x1) * dx + (pt.y - axis.y1) * dy) / len2;
  const projX = axis.x1 + t * dx;
  const projY = axis.y1 + t * dy;
  return { x: 2 * projX - pt.x, y: 2 * projY - pt.y };
}

export function mirrorEntity(ent, axis) {
  if (ent.type === 'line') {
    const p1 = mirrorPoint({ x: ent.x1, y: ent.y1 }, axis);
    const p2 = mirrorPoint({ x: ent.x2, y: ent.y2 }, axis);
    return { ...ent, id: genId('line'), x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  }
  if (ent.type === 'circle') {
    const c = mirrorPoint({ x: ent.cx, y: ent.cy }, axis);
    return { ...ent, id: genId('circle'), cx: c.x, cy: c.y };
  }
  if (ent.type === 'arc') {
    const c = mirrorPoint({ x: ent.cx, y: ent.cy }, axis);
    const p1 = mirrorPoint(
      { x: ent.cx + ent.r * Math.cos(ent.startAngle), y: ent.cy + ent.r * Math.sin(ent.startAngle) },
      axis
    );
    const p2 = mirrorPoint(
      { x: ent.cx + ent.r * Math.cos(ent.endAngle), y: ent.cy + ent.r * Math.sin(ent.endAngle) },
      axis
    );
    const a1 = normAngle(Math.atan2(p1.y - c.cy, p1.x - c.cx));
    const a2 = normAngle(Math.atan2(p2.y - c.cy, p2.x - c.cx));
    // Mirroring reverses orientation, so swap start and end for CCW
    return { ...ent, id: genId('arc'), cx: c.x, cy: c.y, startAngle: a2, endAngle: a1 };
  }
  if (ent.type === 'point') {
    const p = mirrorPoint(ent, axis);
    return { ...ent, id: genId('point'), x: p.x, y: p.y };
  }
  if (ent.type === 'label') {
    const p = mirrorPoint(ent, axis);
    return { ...ent, id: genId('label'), x: p.x, y: p.y };
  }
  return null;
}

export function translateEntity(ent, dx, dy, newId = false) {
  const id = newId ? genId(ent.type) : ent.id;
  if (ent.type === 'line') {
    return { ...ent, id, x1: ent.x1 + dx, y1: ent.y1 + dy, x2: ent.x2 + dx, y2: ent.y2 + dy };
  }
  if (ent.type === 'circle' || ent.type === 'arc') {
    return { ...ent, id, cx: ent.cx + dx, cy: ent.cy + dy };
  }
  if (ent.type === 'point' || ent.type === 'label') {
    return { ...ent, id, x: ent.x + dx, y: ent.y + dy };
  }
  if (ent.type === 'dimension') {
    if (ent.dimType === 'linear') {
      return { ...ent, id, x1: ent.x1 + dx, y1: ent.y1 + dy, x2: ent.x2 + dx, y2: ent.y2 + dy };
    }
    if (ent.dimType === 'radius') {
      return { ...ent, id, cx: ent.cx + dx, cy: ent.cy + dy };
    }
    if (ent.dimType === 'angle') {
      return { ...ent, id, vx: ent.vx + dx, vy: ent.vy + dy };
    }
  }
  return ent;
}

export function rotatePoint(pt, pivot, rad) {
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = pt.x - pivot.x;
  const dy = pt.y - pivot.y;
  return {
    x: pivot.x + dx * cos - dy * sin,
    y: pivot.y + dx * sin + dy * cos
  };
}

export function rotateEntity(ent, pivot, rad, newId = false) {
  const id = newId ? genId(ent.type) : ent.id;
  if (ent.type === 'line') {
    const p1 = rotatePoint({ x: ent.x1, y: ent.y1 }, pivot, rad);
    const p2 = rotatePoint({ x: ent.x2, y: ent.y2 }, pivot, rad);
    return { ...ent, id, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  }
  if (ent.type === 'circle') {
    const c = rotatePoint({ x: ent.cx, y: ent.cy }, pivot, rad);
    return { ...ent, id, cx: c.x, cy: c.y };
  }
  if (ent.type === 'arc') {
    const c = rotatePoint({ x: ent.cx, y: ent.cy }, pivot, rad);
    return {
      ...ent,
      id,
      cx: c.x,
      cy: c.y,
      startAngle: normAngle(ent.startAngle + rad),
      endAngle: normAngle(ent.endAngle + rad)
    };
  }
  if (ent.type === 'point' || ent.type === 'label') {
    const p = rotatePoint(ent, pivot, rad);
    return { ...ent, id, x: p.x, y: p.y };
  }
  return ent;
}
