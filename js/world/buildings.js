import * as THREE from 'three';
import { rng } from '../core/util.js';
import { ROADS, ZONES, BOUNDS, nearestRoad, inRect } from './map.js';
import { rgb } from './geo.js';

const PAINTS = ['#e9dcc0', '#d9c29a', '#c9a58e', '#b9c7b4', '#d5d2cb', '#c6d0d8', '#e2b9a4', '#f0e6d2', '#bfae93', '#a8b9a0', '#d8c3c9', '#e5cf8e'];
export const CLOTHES = ['#c8313f', '#1f6fb2', '#e8a317', '#2f8f5b', '#7b3fa0', '#f2efe6', '#e8622c', '#14909a', '#d4507f', '#33415c'];
const FLOOR = 3;

const beribadh = ROADS[0].pts;
export function embankX(z) {
  for (let i = 0; i + 1 < beribadh.length; i++) {
    const [ax, az] = beribadh[i], [bx, bz] = beribadh[i + 1];
    if (z >= az && z <= bz) return ax + ((bx - ax) * (z - az)) / (bz - az);
  }
  return z < beribadh[0][1] ? beribadh[0][0] : beribadh[beribadh.length - 1][0];
}

// Decide where every building goes (deterministic).
export function layoutBuildings() {
  const r = rng(2024);
  const placed = [];
  const grid = new Map();

  const corners = (b) => {
    const c = Math.cos(b.rot), s = Math.sin(b.rot);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
      const lx = (i * b.w) / 2, lz = (j * b.d) / 2;
      return [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
    });
  };
  const overlap = (a, b) => {
    for (const q of [a.q, b.q]) {
      for (let i = 0; i < 2; i++) {
        const ax = q[i + 1][1] - q[i][1], az = q[i][0] - q[i + 1][0];
        let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
        for (const p of a.q) { const v = p[0] * ax + p[1] * az; a0 = Math.min(a0, v); a1 = Math.max(a1, v); }
        for (const p of b.q) { const v = p[0] * ax + p[1] * az; b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
        if (a1 <= b0 + 0.05 || b1 <= a0 + 0.05) return false;
      }
    }
    return true;
  };

  const tryPlace = (b) => {
    b.q = corners(b);
    const samples = [...b.q, [b.x, b.z]];
    for (let i = 0; i < 4; i++) {
      const p = b.q[i], q = b.q[(i + 1) % 4];
      for (const t of [0.25, 0.5, 0.75]) samples.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
    for (const [x, z] of samples) {
      if (x < embankX(z) + 8 || x > BOUNDS.maxX - 4 || z < BOUNDS.minZ + 3 || z > BOUNDS.maxZ - 3) return false;
      for (const k in ZONES) if (inRect(x, z, ZONES[k].rect, 1.2)) return false;
      const n = nearestRoad(x, z);
      if (n.d < n.road.w / 2 + 2.1) return false;
    }
    // zones smaller than a footprint
    for (const k in ZONES) { const [zx, zz] = ZONES[k].rect; if (Math.hypot(zx - b.x, zz - b.z) < 9) return false; }
    const gx = Math.floor(b.x / 24), gz = Math.floor(b.z / 24);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const o of grid.get(`${gx + i},${gz + j}`) || []) if (overlap(b, o)) return false;
    }
    const key = `${gx},${gz}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(b);
    placed.push(b);
    return true;
  };

  const make = (x, z, w, d, rot, street) => ({
    x, z, w, d, rot, street,
    floors: r.int(3, 7),            // plus the ground floor: 4 to 8 storeys
    paint: r.pick(PAINTS),
    facade: r() < 0.34 ? 0 : r() < 0.55 ? 1 : r() < 0.6 ? 2 : 3,
    seed: r.int(1, 1e9),
  });

  for (const road of ROADS) {
    if (road.kind === 'embank') continue;
    for (let i = 0; i + 1 < road.pts.length; i++) {
      const [ax, az] = road.pts[i], [bx, bz] = road.pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
      for (const side of [-1, 1]) {
        const nx = -dz * side, nz = dx * side;
        const rot = Math.atan2(-nx, -nz);
        let t = 1;
        while (t < len - 4) {
          const w = r.range(7.5, 14), d = r.range(8.5, 12.5);
          const off = road.w / 2 + 2.25 + d / 2;
          if (tryPlace(make(ax + dx * (t + w / 2) + nx * off, az + dz * (t + w / 2) + nz * off, w, d, rot, true))) t += w + r.range(0.1, 0.7);
          else t += 2;
        }
      }
    }
  }
  // back rows
  for (let x = BOUNDS.minX; x < BOUNDS.maxX; x += 11) {
    for (let z = BOUNDS.minZ; z < BOUNDS.maxZ; z += 11) {
      const px = x + r.range(-3, 3), pz = z + r.range(-3, 3);
      const n = nearestRoad(px, pz);
      const rot = Math.abs(n.dx) > Math.abs(n.dz) ? (pz > n.z ? Math.PI : 0) : (px > n.x ? -Math.PI / 2 : Math.PI / 2);
      tryPlace(make(px, pz, r.range(8, 12), r.range(8, 12), rot, false));
    }
  }
  return placed;
}

// Emit one building into the chunk's shell (always drawn) and detail (near only) batches.
export function emitBuilding(b, shell, detail, out) {
  const r = rng(b.seed);
  const { x, z, w, d, rot } = b;
  const c = Math.cos(rot), s = Math.sin(rot);
  const W = (lx, ly, lz) => [x + lx * c + lz * s, ly, z - lx * s + lz * c];
  const H = 3.4 + b.floors * FLOOR;
  const tint = rgb(b.paint);
  const front = `f${b.facade}`;
  const sideMat = r() < 0.25 ? 'brick' : r() < 0.5 ? 'stain' : 'side';
  const sideTint = sideMat === 'brick' ? [1, 0.95, 0.92] : [tint[0] * 0.92, tint[1] * 0.92, tint[2] * 0.92];
  const off = r.int(0, 3) * 0.25;
  const upH = b.floors * FLOOR;

  // ground floor
  shell.box('side', x, 0, z, w, 3.4, d, rot, sideTint, { ao: 0.5, top: null, front: null });
  // upper floors: textured front/back, plain sides
  shell.box(front, x, 3.4, z, w, upH, d, rot, tint, { uv: 12, off, left: null, right: null, top: null });
  const sideFace = (x0, z0, x1, z1) => {
    const len = d, o = r();
    shell.quad(sideMat, [W(x0, 3.4, z0), W(x1, 3.4, z1), W(x1, H, z1), W(x0, H, z0)],
      [[o, 0], [o + len / 5, 0], [o + len / 5, upH / 5], [o, upH / 5]], sideTint);
    // a few small side windows
    const nx = Math.sign(x0);
    for (let f = 0; f < b.floors; f++) {
      if (r() < 0.45) continue;
      const wz = r.range(-d / 2 + 1.2, d / 2 - 1.2), y = 3.4 + f * FLOOR + 1.1, px = x0 + nx * 0.03;
      const za = wz + nx * 0.5, zb = wz - nx * 0.5;
      shell.quad('glass', [W(px, y, za), W(px, y, zb), W(px, y + 1, zb), W(px, y + 1, za)], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    }
  };
  for (const [x0, z0, x1, z1] of [[w / 2, d / 2, w / 2, -d / 2], [-w / 2, -d / 2, -w / 2, d / 2]]) {
    if (r() < 0.3) { sideFace(x0, z0, x1, z1); continue; }   // blank party wall
    const u = r.int(0, 3) * 0.25;
    shell.quad(front, [W(x0, 3.4, z0), W(x1, 3.4, z1), W(x1, H, z1), W(x0, H, z0)],
      [[u, 0], [u + d / 12, 0], [u + d / 12, upH / 12], [u, upH / 12]], [tint[0] * 0.9, tint[1] * 0.9, tint[2] * 0.9]);
  }

  // roof, parapet, rooftop clutter
  shell.quad('roof', [W(-w / 2, H, d / 2), W(w / 2, H, d / 2), W(w / 2, H, -d / 2), W(-w / 2, H, -d / 2)],
    [[0, 0], [w / 3, 0], [w / 3, d / 3], [0, d / 3]], [0.8, 0.78, 0.74]);
  for (const [px, pz, pw, pd] of [[0, d / 2, w, 0.18], [0, -d / 2, w, 0.18], [w / 2, 0, 0.18, d], [-w / 2, 0, 0.18, d]]) {
    const p = W(px, H, pz);
    shell.box('side', p[0], H, p[2], pw + 0.06, 0.9, pd + 0.06, rot, sideTint);
  }
  if (r() < 0.6) {
    const p = W(r.range(-w / 4, w / 4), H, -d / 4);
    shell.box('side', p[0], H, p[2], 2.8, 2.4, 2.8, rot, tint, { top: 'roof' });
  }
  const tanks = r.int(0, 2);
  for (let i = 0; i < tanks; i++) {
    const p = W(r.range(-w / 2 + 1.2, w / 2 - 1.2), H, r.range(0, d / 2 - 1.2));
    const col = r() < 0.6 ? [0.025, 0.025, 0.028] : [0.04, 0.16, 0.36];
    shell.add('plain', TANK, MAT.makeTranslation(p[0], H + 1.3, p[2]), col);
    shell.box('side', p[0], H, p[2], 1.3, 0.55, 1.3, rot, [0.6, 0.58, 0.55]);
  }
  if (r() < 0.3) { // unfinished columns with rebar
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const p = W(sx * (w / 2 - 0.3), H, sz * (d / 2 - 0.3));
      detail.box('roof', p[0], H, p[2], 0.35, 1.5, 0.35, rot);
      for (let k = 0; k < 3; k++) detail.box('rust', p[0] + (k - 1) * 0.1, H + 1.5, p[2] + r.range(-0.1, 0.1), 0.025, r.range(0.4, 0.9), 0.025, 0);
    }
  }
  if (r() < 0.25) { // rooftop washing line
    for (let k = 0; k < 5; k++) out.cloth.push({ p: W(-w / 3 + k * (w / 7.5), H + 1.8, d / 4), rot, color: r.pick(CLOTHES), w: r.range(0.6, 1), h: r.range(0.7, 1.2) });
  }

  // slabs and balconies
  const bays = Math.max(2, Math.round(w / 3));
  const bw = w / bays;
  const balconyBays = [];
  for (let i = 0; i < bays; i++) balconyBays.push(r() < (b.street ? 0.45 : 0.15));
  for (let f = 0; f < b.floors; f++) {
    const y = 3.4 + f * FLOOR;
    const ledge = W(0, y, d / 2 + 0.12);
    detail.box('side', ledge[0], y - 0.08, ledge[2], w + 0.1, 0.14, 0.26, rot, sideTint, { bottom: true });
    for (let i = 0; i < bays; i++) {
      const lx = -w / 2 + bw * (i + 0.5);
      if (balconyBays[i]) {
        const out_ = d / 2 + 0.95;
        const p = W(lx, y, d / 2 + 0.48);
        detail.box('side', p[0], y - 0.1, p[2], bw - 0.3, 0.14, 0.95, rot, tint, { bottom: true });
        const x0 = lx - (bw - 0.3) / 2, x1 = lx + (bw - 0.3) / 2;
        const tall = r() < 0.4 ? 2.75 : 1.05;   // full security cage on some flats
        const gCol = r() < 0.5 ? [0.1, 0.1, 0.1] : [0.55, 0.57, 0.55];
        const rail = (ax, az, bx, bz) => {
          const len = Math.hypot(bx - ax, bz - az);
          detail.quad('grille', [W(ax, y, az), W(bx, y, bz), W(bx, y + tall, bz), W(ax, y + tall, az)],
            [[0, 0], [len / 2, 0], [len / 2, tall > 2 ? 3 : 1], [0, tall > 2 ? 3 : 1]], gCol);
        };
        rail(x0, out_, x1, out_); rail(x0, d / 2, x0, out_); rail(x1, out_, x1, d / 2);
        if (r() < 0.55) {
          const n = r.int(1, 3);
          for (let k = 0; k < n; k++) out.cloth.push({ p: W(lx - bw / 4 + k * 0.6, y + 1.05, out_ + 0.05), rot, color: r.pick(CLOTHES), w: r.range(0.45, 0.75), h: r.range(0.55, 0.95) });
        }
        if (r() < 0.2) { const q = W(x0 + 0.3, y, d / 2 + 0.65); detail.box('plain', q[0], y, q[2], 0.3, 0.3, 0.3, rot, [0.35, 0.14, 0.07]); detail.add('plain', BUSH, MAT.makeTranslation(q[0], y + 0.55, q[2]), [0.05, 0.16, 0.04]); }
      } else if (r() < 0.14) {
        const p = W(lx + bw * 0.28, y, d / 2 + 0.2);
        detail.box('plain', p[0], y + 0.25, p[2], 0.75, 0.48, 0.36, rot, [0.72, 0.72, 0.7], { bottom: true });
      }
    }
  }

  // street level
  const zf = d / 2 + 0.01;
  if (b.street) {
    const n = Math.max(1, Math.round(w / 3.6));
    const sw = w / n;
    for (let i = 0; i < n; i++) {
      const x0 = -w / 2 + sw * i + 0.12, x1 = x0 + sw - 0.24;
      const shop = r.int(0, 7);
      const u0 = (shop % 4) / 4, v0 = shop < 4 ? 0.5 : 0;
      shell.quad('shop', [W(x0, 0.12, zf), W(x1, 0.12, zf), W(x1, 2.55, zf), W(x0, 2.55, zf)],
        [[u0, v0], [u0 + 0.25, v0], [u0 + 0.25, v0 + 0.5], [u0, v0 + 0.5]]);
      if (shop === 3 || shop === 7) continue;
      const sign = r.int(0, 15);
      const su = (sign % 2) * 0.5, sv = 1 - (Math.floor(sign / 2) + 1) / 8;
      shell.quad('sign', [W(x0, 2.6, zf + 0.22), W(x1, 2.6, zf + 0.22), W(x1, 3.38, zf + 0.22), W(x0, 3.38, zf + 0.22)],
        [[su, sv], [su + 0.5, sv], [su + 0.5, sv + 0.125], [su, sv + 0.125]]);
      const t = W((x0 + x1) / 2, 2.45, zf + 0.3);
      detail.box('tube', t[0], 2.46, t[2], Math.min(1.5, sw * 0.5), 0.07, 0.07, rot, [1, 1, 1], { bottom: true });
      const gp = W((x0 + x1) / 2, 0, zf + 1.3);
      out.shopLights.push({ x: gp[0], z: gp[2] });
      if (r() < 0.4) {
        detail.quad('tin', [W(x0, 2.2, zf + 1.25), W(x1, 2.2, zf + 1.25), W(x1, 2.58, zf + 0.2), W(x0, 2.58, zf + 0.2)],
          [[0, 0], [sw / 2, 0], [sw / 2, 0.6], [0, 0.6]], r.pick([[0.8, 0.82, 0.85], [0.55, 0.3, 0.2], [0.25, 0.45, 0.5]]));
      }
      if (r() < 0.35) { // goods on the pavement
        for (let k = 0; k < 4; k++) {
          const q = W(x0 + 0.3 + k * 0.35, 0, zf + 0.5);
          detail.box('paint', q[0], 0.12, q[2], 0.3, r.range(0.25, 0.7), 0.3, rot, rgb(r.pick(CLOTHES)));
        }
      }
    }
    // step
    const st = W(0, 0, d / 2 + 0.16);
    detail.box('roof', st[0], 0, st[2], w, 0.2, 0.32, rot);
  } else {
    shell.quad('side', [W(-w / 2, 0, d / 2), W(w / 2, 0, d / 2), W(w / 2, 3.4, d / 2), W(-w / 2, 3.4, d / 2)],
      [[0, 0], [w / 3, 0], [w / 3, 1.1], [0, 1.1]], sideTint);
    shell.quad('rust', [W(-1.3, 0, zf), W(1.3, 0, zf), W(1.3, 2.4, zf), W(-1.3, 2.4, zf)], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.7, 0.75, 0.9]);
  }

  // baked contact shadow round the base
  const strip = (a, bb, ao, bo) => detail.quad('ao', [W(ao[0], 0.14, ao[1]), W(bo[0], 0.14, bo[1]), W(bb[0], 0.14, bb[1]), W(a[0], 0.14, a[1])], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  strip([-w / 2, d / 2], [w / 2, d / 2], [-w / 2, d / 2 + 1.1], [w / 2, d / 2 + 1.1]);
  strip([w / 2, d / 2], [w / 2, -d / 2], [w / 2 + 1.1, d / 2], [w / 2 + 1.1, -d / 2]);
  strip([-w / 2, -d / 2], [-w / 2, d / 2], [-w / 2 - 1.1, -d / 2], [-w / 2 - 1.1, d / 2]);
  return H;
}

const TANK = new THREE.CylinderGeometry(0.68, 0.68, 1.5, 10);
const BUSH = new THREE.IcosahedronGeometry(0.28, 0);
const MAT = new THREE.Matrix4();
