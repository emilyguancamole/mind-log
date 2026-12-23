/**
 * Places the nodes of a small graph (a few dozen) inside a box: linked nodes close together, nothing
 * overlapping, labels included. Deterministic, so the same journal always draws the same picture.
 */

export interface LayoutNode {
  /** Circle radius. */
  r: number;
  /** Width of the label drawn under the circle. */
  labelWidth: number;
}

export interface LayoutLink {
  a: number;
  b: number;
  /** 0–1; stronger links pull closer. */
  strength: number;
}

export interface Point {
  x: number;
  y: number;
}

export const LABEL_HEIGHT = 16;
const GAP = 5;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** How far towards each wall the graph spreads before the pull to the middle wins. */
const FILL = 0.62;

export function layoutGraph(nodes: readonly LayoutNode[], links: readonly LayoutLink[], width: number, height: number): Point[] {
  const n = nodes.length;
  if (!n) return [];
  // Each node is a box: the circle with its label underneath. `min`/`max` keep the whole box on screen.
  const box = nodes.map((nd) => {
    const w = Math.max(nd.r, nd.labelWidth / 2) + GAP;
    const up = nd.r + GAP;
    const down = nd.r + LABEL_HEIGHT + GAP;
    return { w, up, down, minX: w, maxX: Math.max(w, width - w), minY: up, maxY: Math.max(up, height - down) };
  });
  const clamp = (p: Point, i: number) => {
    p.x = Math.min(Math.max(p.x, box[i].minX), box[i].maxX);
    p.y = Math.min(Math.max(p.y, box[i].minY), box[i].maxY);
  };
  const cx = width / 2;
  const cy = height / 2;
  if (n === 1) return [{ x: cx, y: cy }];
  // Start on a sunflower spiral: node 0 (the biggest topic) in the middle, the rest winding outwards.
  const pts: Point[] = nodes.map((_, i) => {
    const d = Math.sqrt((i + 0.5) / n) * 0.45;
    return { x: cx + d * width * Math.cos(i * GOLDEN_ANGLE), y: cy + d * height * Math.sin(i * GOLDEN_ANGLE) };
  });

  // 1. Fruchterman–Reingold: every pair repels and links attract. A pull to the middle balances the
  //    repulsion at about `FILL` of the way to each wall, separately across and down, so the graph
  //    settles into the shape of the screen (tall on iPhone, wide on Mac) without piling up at its edges.
  const k = Math.sqrt((width * height) / n) * 0.6;
  const gx = (n * k * k) / (FILL * width) ** 2;
  const gy = (n * k * k) / (FILL * height) ** 2;
  const STEPS = 300;
  for (let step = 0; step < STEPS; step++) {
    const move: Point[] = pts.map((p) => ({ x: (cx - p.x) * gx, y: (cy - p.y) * gy }));
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = pts[j].x - pts[i].x;
        let dy = pts[j].y - pts[i].y;
        if (!dx && !dy) dx = dy = 0.01 * (j - i);
        const d2 = dx * dx + dy * dy;
        const push = (k * k) / d2;
        move[i].x -= dx * push;
        move[i].y -= dy * push;
        move[j].x += dx * push;
        move[j].y += dy * push;
      }
    }
    for (const l of links) {
      const dx = pts[l.b].x - pts[l.a].x;
      const dy = pts[l.b].y - pts[l.a].y;
      const pull = (Math.hypot(dx, dy) / k) * (0.4 + 1.2 * l.strength);
      move[l.a].x += dx * pull;
      move[l.a].y += dy * pull;
      move[l.b].x -= dx * pull;
      move[l.b].y -= dy * pull;
    }
    // Cooling: big moves early to untangle, small ones late to settle.
    const heat = (Math.min(width, height) / 10) * (1 - step / STEPS) + 0.5;
    for (let i = 0; i < n; i++) {
      const len = Math.hypot(move[i].x, move[i].y) || 1;
      const scale = Math.min(len, heat) / len;
      pts[i].x += move[i].x * scale;
      pts[i].y += move[i].y * scale;
      clamp(pts[i], i);
    }
  }

  // 2. Nudge apart anything (circle + label) that still overlaps.
  for (let pass = 0; pass < 120; pass++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = box[i];
        const b = box[j];
        const dx = pts[j].x - pts[i].x;
        // Boxes are taller below the circle (the label), so compare their vertical centres.
        const dy = pts[j].y + (b.down - b.up) / 2 - (pts[i].y + (a.down - a.up) / 2);
        const ox = a.w + b.w - Math.abs(dx);
        const oy = (a.up + a.down + b.up + b.down) / 2 - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        if (ox < oy) {
          const s = (ox / 2 + 0.5) * (dx < 0 ? -1 : 1);
          pts[i].x -= s;
          pts[j].x += s;
        } else {
          const s = (oy / 2 + 0.5) * (dy < 0 ? -1 : 1);
          pts[i].y -= s;
          pts[j].y += s;
        }
      }
    }
    pts.forEach(clamp);
    if (!moved) break;
  }
  return pts;
}
