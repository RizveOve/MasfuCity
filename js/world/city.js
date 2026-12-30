import * as THREE from 'three';
import { rng, clamp } from '../core/util.js';
import { ROADS, ZONES, BOUNDS, RIVER_X, PLACES, nearestRoad, inRect } from './map.js';
import { GeoBuilder, rgb } from './geo.js';
import { layoutBuildings, emitBuilding, embankX, CLOTHES } from './buildings.js';
import { buildLandmarks, buildGarage, GARAGE_WALLS, signMesh } from './landmarks.js';
import { swaying, U } from './materials.js';
import { canvas, tex, radialTexture, streakTexture, waterNormal } from './textures.js';

const CHUNK = 120;
const M4 = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const V = new THREE.Vector3();
const S = new THREE.Vector3();
export const compose = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) =>
  M4.compose(V.set(x, y, z), Q.setFromEuler(E.set(0, ry, 0)), S.set(sx, sy, sz));

export class City {
  constructor(scene, M, colliders) {
    this.scene = scene;
    this.M = M;
    this.colliders = colliders;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.chunks = new Map();
    this.out = { cloth: [], shopLights: [], lamps: [], fairy: [], people: [], steam: [] };
    this.signs = [];
  }

  chunk(x, z) {
    const i = Math.floor(x / CHUNK), j = Math.floor(z / CHUNK), k = `${i},${j}`;
    let c = this.chunks.get(k);
    if (!c) {
      c = { x: (i + 0.5) * CHUNK, z: (j + 0.5) * CHUNK, shell: new GeoBuilder(), detail: new GeoBuilder(), shellGroup: new THREE.Group(), detailGroup: new THREE.Group() };
      this.group.add(c.shellGroup, c.detailGroup);
      this.chunks.set(k, c);
    }
    return c;
  }

  // Generator so the loading screen can breathe between stages.
  *build() {
    const landmarkGeo = new GeoBuilder();
    const landmarkDetail = new GeoBuilder();
    this.ground(landmarkGeo);
    yield 'Laying roads';
    this.roads(landmarkGeo);
    yield 'Raising buildings';
    this.buildings = layoutBuildings();
    let n = 0;
    for (const b of this.buildings) {
      const c = this.chunk(b.x, b.z);
      const h = emitBuilding(b, c.shell, c.detail, this.out);
      this.colliders.add(b.x, b.z, b.w + 0.1, b.d + 0.1, b.rot, h);
      if (++n % 120 === 0) yield 'Raising buildings';
    }
    yield 'Opening the bazaar';
    const lm = new THREE.Group();
    this.group.add(lm);
    buildLandmarks({ geo: landmarkGeo, detail: landmarkDetail, colliders: this.colliders, out: this.out, parent: lm });
    this.streetLife();
    yield 'Stringing wires';
    this.wires();
    this.trees(landmarkGeo);
    this.skyline(landmarkGeo);

    this.landmarkGroup = new THREE.Group();
    this.group.add(this.landmarkGroup);
    landmarkGeo.build(this.M, this.landmarkGroup);
    landmarkDetail.build(this.M, this.landmarkGroup);
    this.signGroup = lm;

    for (const c of this.chunks.values()) {
      c.shell.build(this.M, c.shellGroup);
      c.detail.build(this.M, c.detailGroup);
    }
    yield 'Lighting lamps';
    this.instances();
    this.water();
    this.garageGroup = new THREE.Group();
    this.scene.add(this.garageGroup);
    for (const [x, z, w, d] of GARAGE_WALLS()) this.colliders.add(x, z, w, d, 0, 5);
  }

  setGarage(stage) {
    const g = this.garageGroup;
    g.traverse((o) => o.geometry?.dispose());
    g.clear();
    const geo = new GeoBuilder();
    buildGarage(stage, geo, g);
    geo.build(this.M, g);
  }

  ground(geo) {
    const east = BOUNDS.maxX + 260, far = 420;
    const zs = [-far, ...ROADS[0].pts.map((p) => p[1]), far];
    for (let i = 0; i + 1 < zs.length; i++) {
      const z0 = zs[i], z1 = zs[i + 1];
      const x0 = embankX(z0) - 7, x1 = embankX(z1) - 7;
      geo.flat('dirt', [[x0, z0], [x1, z1], [east, z1], [east, z0]], 0, 5);
      // embankment slope down to the river, paved with brick blocks
      geo.quad('brick', [[x0 - 9, -2.4, z0], [x1 - 9, -2.4, z1], [x1, 0, z1], [x0, 0, z0]],
        [[0, 0], [(z1 - z0) / 4, 0], [(z1 - z0) / 4, 2.5], [0, 2.5]], [0.75, 0.72, 0.68]);
    }
    // far bank
    geo.flat('grass', [[-760, -far], [-760, far], [-470, far], [-470, -far]], -0.6, 8);
    // boundary walls so nothing drives off the map
    this.colliders.add(BOUNDS.maxX + 3, 0, 4, 520, 0, 12);
    this.colliders.add(0, BOUNDS.minZ - 3, 660, 4, 0, 12);
    this.colliders.add(0, BOUNDS.maxZ + 3, 660, 4, 0, 12);
    for (let z = BOUNDS.minZ; z < BOUNDS.maxZ; z += 6) {
      const a = embankX(z) - 6.6, b = embankX(z + 6) - 6.6;
      this.colliders.add((a + b) / 2 - 0.3, z + 3, 0.6, 6.6, Math.atan2(b - a, 6), 0.8);
      geo.box('paint', a, 0, z, 0.3, 0.75, 0.3, 0, rgb('#e8e4da'));
      geo.box('paint', a, 0.45, z, 0.33, 0.18, 0.33, 0, rgb('#b3122a'));
    }
  }

  roads(geo) {
    const disc = (x, z, r, key, y) => {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2, b = ((i + 1) / 12) * Math.PI * 2;
        const p = [[x, z], [x + Math.cos(b) * r, z + Math.sin(b) * r], [x + Math.cos(a) * r, z + Math.sin(a) * r], [x + Math.cos(a) * r, z + Math.sin(a) * r]];
        geo.flat(key, p, y, 6);
      }
    };
    const onOtherRoad = (x, z, road, pad) => ROADS.some((o) => {
      if (o === road) return false;
      return o.pts.some((p, i) => {
        if (i + 1 >= o.pts.length) return false;
        const [ax, az] = p, [bx, bz] = o.pts[i + 1];
        const vx = bx - ax, vz = bz - az;
        const t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1);
        return Math.hypot(x - ax - vx * t, z - az - vz * t) < o.w / 2 + pad;
      });
    });

    for (const road of ROADS) {
      const hw = road.w / 2;
      for (let i = 0; i + 1 < road.pts.length; i++) {
        const [ax, az] = road.pts[i], [bx, bz] = road.pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
        const rx = -dz, rz = dx;
        geo.flat('road', [[ax - rx * hw, az - rz * hw], [ax + rx * hw, az + rz * hw], [bx + rx * hw, bz + rz * hw], [bx - rx * hw, bz - rz * hw]], 0.03, 6);
        if (i) disc(ax, az, hw, 'road', 0.03);
        // pavements, broken where streets cross
        for (let t = 0; t < len; t += 2) {
          const t1 = Math.min(len, t + 2), m = (t + t1) / 2;
          for (const side of [-1, 1]) {
            if (road.kind === 'embank' && side * rx < 0) continue;
            const ox = rx * side, oz = rz * side;
            if (onOtherRoad(ax + dx * m + ox * (hw + 1), az + dz * m + oz * (hw + 1), road, 0.6)) continue;
            const p = (tt, off) => [ax + dx * tt + ox * off, az + dz * tt + oz * off];
            const quad = [p(t, hw), p(t, hw + 2), p(t1, hw + 2), p(t1, hw)];
            geo.flat('paving', side > 0 ? quad : quad.slice().reverse(), 0.12, 2.4);
            const curb = [[...p(t, hw), 0], [...p(t1, hw), 0], [...p(t1, hw), 1], [...p(t, hw), 1]].map(([x, z, top]) => [x, top ? 0.12 : 0.02, z]);
            const stripe = Math.floor(t / 2) % 2 && road.kind === 'main';
            geo.quad('paint', side < 0 ? curb : [curb[1], curb[0], curb[3], curb[2]], [[0, 0], [1, 0], [1, 0.1], [0, 0.1]], stripe ? [0.04, 0.04, 0.04] : [0.55, 0.5, 0.2]);
          }
          // centre line
          if (road.w >= 9 && Math.floor(t / 2) % 3 === 0 && !onOtherRoad(ax + dx * m, az + dz * m, road, 1)) {
            const p = (tt, off) => [ax + dx * tt + rx * off, az + dz * tt + rz * off];
            geo.flat('paint', [p(t, -0.08), p(t, 0.08), p(t1, 0.08), p(t1, -0.08)], 0.045, 1, [0.62, 0.6, 0.52]);
          }
        }
      }
    }
    // speed breakers near the school and the market
    for (const [x, z, rot] of [[20, -112, 0], [20, -176, 0], [120, 52, 0], [150, 60, Math.PI / 2]]) {
      for (let i = -4; i <= 4; i++) {
        const lx = i * 1.05;
        geo.box('paint', x + lx * Math.cos(rot), 0, z - lx * Math.sin(rot), 1.05, 0.09, 0.6, rot, i % 2 ? [0.7, 0.55, 0.02] : [0.03, 0.03, 0.03]);
      }
    }
  }

  streetLife() {
    const r = rng(555);
    const free = (x, z) => !this.colliders.blocked(x, z, 0.9);
    // Tea stalls
    const stalls = [[-52, 66], [28, 68], [112, -30], [-142, -40], [212, 68], [12, -82], [-156, 142], [128, 142], [-250, -124], [62, 70]];
    stalls.forEach(([x, z], idx) => {
      const n = nearestRoad(x, z);
      const rot = Math.atan2(n.x - x, n.z - z);
      const c = this.chunk(x, z), g = c.detail;
      const w = (lx, lz) => [x + lx * Math.cos(rot) + lz * Math.sin(rot), z - lx * Math.sin(rot) + lz * Math.cos(rot)];
      const box = (mat, lx, y, lz, bw, bh, bd, col) => { const p = w(lx, lz); g.box(mat, p[0], y, p[1], bw, bh, bd, rot, col, { bottom: true }); };
      box('wood', 0, 0, 0, 1.9, 1, 0.8);
      for (const sx of [-1.1, 1.1]) for (const sz of [-0.7, 0.8]) box('wood', sx, 0, sz, 0.09, 2.2, 0.09);
      box('tin', 0, 2.2, 0.1, 2.7, 0.06, 2.1, [0.6, 0.45, 0.35]);
      box('metal', -0.5, 1, 0, 0.34, 0.34, 0.34, [0.6, 0.6, 0.62]);
      for (let i = 0; i < 6; i++) box('glass', 0.05 + i * 0.13, 1, 0.2, 0.08, 0.13, 0.08);
      for (let i = 0; i < 3; i++) box('paint', -0.6 + i * 0.55, 1.6, -0.62, 0.3, 0.45, 0.12, rgb(r.pick(CLOTHES)));
      box('wood', 0, 0.4, 1.6, 1.8, 0.08, 0.34);
      for (const sx of [-0.8, 0.8]) box('wood', sx, 0, 1.6, 0.08, 0.4, 0.3);
      box('tube', 0, 2.08, 0.7, 0.9, 0.06, 0.06);
      const v = w(0, -0.55);
      this.out.people.push({ x: v[0], z: v[1], h: rot, anim: 'idle' });
      for (const lx of [-0.5, 0.45]) {
        if (r() < 0.75) { const s = w(lx, 1.6); this.out.people.push({ x: s[0], z: s[1], h: rot + Math.PI, anim: 'sit' }); }
      }
      this.out.shopLights.push({ x: w(0, 1)[0], z: w(0, 1)[1] });
      this.out.steam.push({ x: w(-0.5, 0)[0], y: 1.4, z: w(-0.5, 0)[1] });
      this.colliders.add(x, z, 2.2, 1.4, rot, 2.3);
      if (idx === 0) signMesh(this.group, ['মামার চা', 'TEA 10৳'], w(0, 1.17)[0], 2.45, w(0, 1.17)[1], 1.8, rot, '#0f6b4f');
    });

    // Fuchka carts
    for (const [x, z] of [[33, -122], [33, -168], [131, 68], [-4, 68], [129, -84], [-140, 68], [210, 142]]) {
      if (!free(x, z)) continue;
      const n = nearestRoad(x, z);
      const rot = Math.atan2(n.x - x, n.z - z);
      const g = this.chunk(x, z).detail;
      const w = (lx, lz) => [x + lx * Math.cos(rot) + lz * Math.sin(rot), z - lx * Math.sin(rot) + lz * Math.cos(rot)];
      const box = (mat, lx, y, lz, bw, bh, bd, col) => { const p = w(lx, lz); g.box(mat, p[0], y, p[1], bw, bh, bd, rot, col, { bottom: true }); };
      box('paint', 0, 0.55, 0, 1.6, 0.4, 0.8, rgb('#1f6fb2'));
      box('paint', 0, 0.62, 0.41, 1.6, 0.12, 0.02, rgb('#ffd23f'));
      for (const sx of [-0.7, 0.7]) for (const sz of [-0.42, 0.42]) {
        const p = w(sx, sz);
        g.add('plain', WHEEL, compose(p[0], 0.3, p[1], rot), [0.02, 0.02, 0.02]);
      }
      for (const sx of [-0.55, 0.55]) box('metal', sx, 0.95, 0, 0.03, 0.55, 0.6, [0.7, 0.7, 0.72]);
      box('metal', 0, 1.5, 0, 1.15, 0.03, 0.6, [0.7, 0.7, 0.72]);
      for (let i = 0; i < 46; i++) {
        const lx = r.range(-0.45, 0.45), lz = r.range(-0.22, 0.22), p = w(lx, lz);
        g.add('paint', PURI, compose(p[0], 1 + r() * 0.3 * (1 - Math.abs(lx) * 1.5), p[1]), [0.6, 0.3, 0.05]);
      }
      box('metal', 0.72, 0.95, 0, 0.2, 0.32, 0.2, [0.6, 0.6, 0.62]);
      box('wood', 0, 0.95, -0.34, 0.05, 1.3, 0.05);
      const u = w(0, -0.34);
      g.add('paint', UMBRELLA, compose(u[0], 2.3, u[1]), rgb(r.pick(['#d4223a', '#1f8f5b', '#e8761d'])));
      const v = w(0, -0.8);
      this.out.people.push({ x: v[0], z: v[1], h: rot, anim: 'idle' });
      const cust = w(0.3, 0.95);
      this.out.people.push({ x: cust[0], z: cust[1], h: rot + Math.PI, anim: 'idle' });
      this.colliders.add(x, z, 1.6, 0.8, rot, 1.5);
    }

    // Shelter banner for the flood mission
    const [sx, sz] = [PLACES.shelter.x, PLACES.shelter.z];
    signMesh(this.group, ['আশ্রয় কেন্দ্র', 'FLOOD SHELTER'], sx + 4, 2.6, sz, 3.6, -Math.PI / 2, '#14406b');
  }

  wires() {
    const r = rng(808);
    const ribbon = (g, a, b, sag, th = 0.022) => {
      const n = 5;
      const p = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t];
      for (let i = 0; i < n; i++) {
        const u = p(i / n), v = p((i + 1) / n);
        g.quad('wire', [[u[0], u[1] - th, u[2]], [v[0], v[1] - th, v[2]], [v[0], v[1] + th, v[2]], [u[0], u[1] + th, u[2]]], UV);
      }
    };
    this.M.wire.side = THREE.DoubleSide;
    for (const road of ROADS) {
      if (road.kind === 'lane' && r() < 0.3) continue;
      let prev = null, k = 0;
      for (let i = 0; i + 1 < road.pts.length; i++) {
        const [ax, az] = road.pts[i], [bx, bz] = road.pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
        const rx = -dz, rz = dx;
        const off = road.w / 2 + 0.7;
        const side = road.kind === 'embank' ? (rx > 0 ? 1 : -1) : 1;
        for (let t = 8; t < len - 4; t += 25) {
          const x = ax + dx * t + rx * off * side, z = az + dz * t + rz * off * side;
          const near = nearestRoad(x, z);
          if (near.road !== road && near.d < near.road.w / 2 + 0.8) continue;
          const c = this.chunk(x, z);
          c.shell.add('roof', POLE, compose(x, 4.3, z), [0.85, 0.82, 0.76]);
          c.detail.box('rust', x, 7.9, z, 1.4, 0.09, 0.09, Math.atan2(-rz, rx));
          c.detail.box('rust', x, 7.3, z, 1, 0.09, 0.09, Math.atan2(-rz, rx));
          if (r() < 0.16) c.detail.box('rust', x, 5.6, z, 0.8, 1, 0.65, Math.atan2(-rz, rx), [0.7, 0.75, 0.8], { bottom: true });
          this.colliders.add(x, z, 0.36, 0.36, 0, 8.6);
          if (k++ % 2 === 0) { // street lamp
            const lx = x - rx * side * 1.7, lz = z - rz * side * 1.7;
            c.detail.box('metal', (x + lx) / 2, 6.4, (z + lz) / 2, 1.8, 0.07, 0.07, Math.atan2(rz * side, -rx * side), [0.3, 0.3, 0.3]);
            c.detail.box('lamp', lx, 6.3, lz, 0.45, 0.14, 0.22, Math.atan2(rz, -rx), [1, 1, 1], { bottom: true });
            this.out.lamps.push({ x: lx, z: lz });
          }
          if (prev && Math.hypot(x - prev.x, z - prev.z) < 55) {
            for (let w = 0; w < 7; w++) {
              const h = 6.2 + (w % 4) * 0.55, o = (w - 3) * 0.14;
              ribbon(c.detail, [prev.x + rx * o, h + r() * 0.25, prev.z + rz * o], [x + rx * o, h + r() * 0.25, z + rz * o], r.range(0.15, 0.75));
            }
          }
          // drops across the street to balconies
          for (let w = 0; w < 3; w++) {
            if (r() < 0.35) continue;
            const reach = road.w + r.range(1, 3.5), slide = r.range(-9, 9);
            ribbon(c.detail, [x, r.range(5.8, 7.6), z], [x - rx * side * reach + dx * slide, r.range(4.5, 8), z - rz * side * reach + dz * slide], r.range(0.2, 0.9), 0.016);
          }
          // the famous knot
          if (r() < 0.3) for (let w = 0; w < 6; w++) ribbon(c.detail, [x, 6.6 + r(), z], [x + dx * r.range(-1.2, 1.2), 6 + r(), z + dz * r.range(-1.2, 1.2)], r.range(0.3, 0.8), 0.014);
          prev = { x, z };
        }
      }
    }
  }

  trees(geo) {
    const r = rng(99);
    const spots = [];
    const [sx, sz, sw, sd] = ZONES.school.rect;
    for (let i = 0; i < 9; i++) spots.push([sx - sw / 2 + 3, sz - sd / 2 + 6 + i * 7.5]);
    const [mx, mz, mw, md] = ZONES.mosque.rect;
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [-0.6, -1], [0.6, -1]]) spots.push([mx + (dx * mw) / 2 - dx * 2.5, mz + (dz * md) / 2 - dz * 2.5, dz < 0 ? 0 : 1]);
    for (let z = BOUNDS.minZ + 10; z < BOUNDS.maxZ; z += r.range(9, 20)) spots.push([embankX(z) - 8.5, z, r() < 0.5 ? 1 : 0]);
    for (let i = 0; i < 260; i++) {
      const x = r.range(embankX(0) + 12, BOUNDS.maxX - 5), z = r.range(BOUNDS.minZ + 5, BOUNDS.maxZ - 5);
      const n = nearestRoad(x, z);
      if (n.d < n.road.w / 2 + 1.2 || n.d > n.road.w / 2 + 14) continue;
      if (this.colliders.blocked(x, z, 1) || Object.values(ZONES).some((q) => inRect(x, z, q.rect, 1))) continue;
      spots.push([x, z, r() < 0.2 ? 1 : 0]);
    }
    const leafC = canvas(256, 256), g = leafC.getContext('2d');
    for (let i = 0; i < 420; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * 112, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d;
      g.fillStyle = `hsl(${r.int(72, 125)} ${r.int(30, 60)}% ${r.int(16, 40)}%)`;
      g.save(); g.translate(x, y); g.rotate(r() * 6.283);
      g.beginPath(); g.ellipse(0, 0, 14, 6, 0, 0, 7); g.fill(); g.restore();
    }
    const palmC = canvas(256, 128), p = palmC.getContext('2d');
    for (let x = 4; x < 250; x += 7) {
      const len = 60 * Math.sin((x / 256) * Math.PI) + 8;
      p.strokeStyle = `hsl(${r.int(78, 110)} 45% ${r.int(22, 36)}%)`; p.lineWidth = 5;
      for (const s of [-1, 1]) { p.beginPath(); p.moveTo(x, 64); p.quadraticCurveTo(x + 12, 64 + s * len * 0.5, x + 24, 64 + s * len); p.stroke(); }
    }
    p.strokeStyle = '#6a5a32'; p.lineWidth = 4; p.beginPath(); p.moveTo(0, 64); p.lineTo(250, 64); p.stroke();
    const leafMat = (map) => swaying(new THREE.MeshStandardMaterial({ map: tex(map, { srgb: true, repeat: false }), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 }), 0.14);
    const leafGeo = new THREE.PlaneGeometry(2.6, 2.6);
    const frondGeo = new THREE.PlaneGeometry(3.6, 1.3, 6, 1);
    frondGeo.translate(1.8, 0, 0);
    frondGeo.rotateX(-Math.PI / 2);
    const fp = frondGeo.attributes.position;
    for (let i = 0; i < fp.count; i++) fp.setY(i, Math.sin((fp.getX(i) / 3.6) * 2.4) * 0.8 - (fp.getX(i) / 3.6) * 0.3);
    frondGeo.computeVertexNormals();

    const leaves = [], fronds = [];
    for (const [x, z, palm] of spots) {
      const c = this.chunk(x, z);
      if (palm) {
        const h = r.range(6.5, 9);
        c.shell.add('wood', TRUNK, compose(x, h / 2, z, 0, 0.6, h, 0.6), [0.62, 0.55, 0.45]);
        for (let i = 0; i < 9; i++) fronds.push({ x, y: h, z, ry: (i / 9) * 6.283 + r(), s: r.range(0.85, 1.15) });
      } else {
        const h = r.range(2.6, 3.8);
        c.shell.add('wood', TRUNK, compose(x, h / 2, z, 0, 1, h, 1), [0.5, 0.42, 0.34]);
        for (let i = 0; i < 26; i++) {
          leaves.push({ x: x + r.range(-1.7, 1.7), y: h + r.range(-0.3, 2.4), z: z + r.range(-1.7, 1.7), ry: r() * 6.283, s: r.range(0.6, 1.05) });
        }
      }
      this.colliders.add(x, z, 0.4, 0.4, 0, 3);
    }
    const inst = (geoI, mat, list) => {
      const m = new THREE.InstancedMesh(geoI, mat, list.length);
      list.forEach((t, i) => {
        m.setMatrixAt(i, compose(t.x, t.y, t.z, t.ry, t.s, t.s, t.s));
        const k = 0.75 + r() * 0.45;
        m.setColorAt(i, new THREE.Color(k, k, k * 0.95));
      });
      m.castShadow = true;
      m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: mat.map, alphaTest: 0.5 });
      this.group.add(m);
    };
    inst(leafGeo, leafMat(leafC), leaves);
    inst(frondGeo, leafMat(palmC), fronds);
  }

  // Cheap blocks beyond the edge of the map so the horizon is a city, not a void.
  skyline(geo) {
    const r = rng(321);
    for (let i = 0; i < 260; i++) {
      let x, z;
      const side = i % 3;
      if (side === 0) { x = r.range(BOUNDS.maxX + 14, BOUNDS.maxX + 150); z = r.range(-380, 380); }
      else { x = r.range(-270, BOUNDS.maxX + 14); z = (side === 1 ? -1 : 1) * r.range(BOUNDS.maxZ + 14, BOUNDS.maxZ + 140); }
      const w = r.range(12, 24), h = r.int(4, 9) * 3;
      geo.box(`f${r.int(0, 3)}`, x, 0, z, w, h, r.range(12, 20), 0, rgb(r.pick(['#d9ccb0', '#c2a995', '#aebbae', '#cfc9bd'])), { uv: 12, top: 'roof' });
    }
    // across the river: brick kilns with their tall chimneys
    for (const [x, z] of [[-520, -160], [-560, 60], [-500, 210]]) {
      geo.add('brick', CHIMNEY, compose(x, 15, z, 0, 1, 1, 1), [1, 0.9, 0.85]);
      geo.box('brick', x + 12, 0, z, 18, 4, 9, 0, [0.9, 0.8, 0.75], { top: 'tin' });
    }
  }

  instances() {
    const r = rng(4);
    const add = (geo, mat, list, fn, parent = this.group) => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
      m.count = list.length;
      list.forEach((o, i) => fn(m, o, i));
      parent.add(m);
      return m;
    };
    // laundry, grouped by chunk so distant washing is culled
    const clothGeo = new THREE.PlaneGeometry(1, 1, 2, 3);
    clothGeo.translate(0, -0.5, 0);
    const clothMat = swaying(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.95 }), 0.5);
    const byChunk = new Map();
    for (const c of this.out.cloth) {
      const k = this.chunk(c.p[0], c.p[2]);
      if (!byChunk.has(k)) byChunk.set(k, []);
      byChunk.get(k).push(c);
    }
    for (const [chunk, list] of byChunk) {
      add(clothGeo, clothMat, list, (m, c, i) => {
        m.setMatrixAt(i, compose(c.p[0], c.p[1], c.p[2], c.rot, c.w, c.h, 1));
        m.setColorAt(i, new THREE.Color(c.color).multiplyScalar(0.8));
      }, chunk.detailGroup);
    }

    // light pools on the ground
    const poolTex = radialTexture('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)');
    const plane = new THREE.PlaneGeometry(1, 1);
    plane.rotateX(-Math.PI / 2);
    const poolMat = (color) => new THREE.MeshBasicMaterial({ map: poolTex, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    this.lampPoolMat = poolMat(0xffb35c);
    this.shopPoolMat = poolMat(0xcdf5dc);
    add(plane, this.lampPoolMat, this.out.lamps, (m, o, i) => m.setMatrixAt(i, compose(o.x, 0.15, o.z, 0, 11, 1, 11)));
    add(plane, this.shopPoolMat, this.out.shopLights, (m, o, i) => m.setMatrixAt(i, compose(o.x, 0.16, o.z, 0, 4.2, 1, 3.6)));

    // long wet-road reflections that stretch towards the camera
    const streaks = [...this.out.lamps.map((o) => ({ ...o, c: 0xffb060, l: 13 })), ...this.out.shopLights.map((o) => ({ ...o, c: r.pick([0xcfffe6, 0xfff0c0, 0xff8a70, 0x8ab8ff]), l: 6 }))];
    const sg = new THREE.PlaneGeometry(1, 1);
    this.streakMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { map: { value: streakTexture() }, opacity: { value: 0 }, uTime: U.time },
      vertexShader: `
        varying vec2 vUv; varying vec3 vCol; varying float vFade; uniform float uTime;
        void main(){
          vec3 c = instanceMatrix[3].xyz; float len = instanceMatrix[0][0];
          vec2 d = normalize(cameraPosition.xz - c.xz + 1e-3);
          vec2 s = vec2(-d.y, d.x);
          vec2 p = c.xz + d * (position.y + 0.42) * len + s * position.x * 0.9;
          vUv = uv; vCol = instanceColor; vFade = smoothstep(130.0, 50.0, distance(cameraPosition.xz, c.xz));
          gl_Position = projectionMatrix * viewMatrix * vec4(p.x, 0.17, p.y, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform float opacity, uTime; varying vec2 vUv; varying vec3 vCol; varying float vFade;
        void main(){
          vec2 uv = vUv; uv.x += sin(uv.y*60.0 + uTime*5.0)*0.05;
          gl_FragColor = vec4(vCol, texture2D(map, uv).a * opacity * vFade);
        }`,
    });
    this.streaks = add(sg, this.streakMat, streaks, (m, o, i) => {
      m.setMatrixAt(i, compose(o.x, 0, o.z, 0, o.l, 1, 1));
      m.setColorAt(i, new THREE.Color(o.c));
    });
    this.streaks.frustumCulled = false;

    // wedding fairy lamps
    this.fairyMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    add(new THREE.SphereGeometry(0.07, 6, 4), this.fairyMat, this.out.fairy, (m, o, i) => {
      m.setMatrixAt(i, compose(o.x, o.y, o.z));
      m.setColorAt(i, new THREE.Color(o.color));
    });
    this.fairyBoost = 1;
  }

  water() {
    this.waterNormal = waterNormal();
    this.waterNormal.repeat.set(11, 42);
    const mat = new THREE.MeshStandardMaterial({ color: 0x4f4128, roughness: 0.16, metalness: 0.15, envMapIntensity: 0.55, normalMap: this.waterNormal, normalScale: new THREE.Vector2(0.22, 0.22) });
    const river = new THREE.Mesh(new THREE.PlaneGeometry(230, 900), mat);
    river.rotation.x = -Math.PI / 2;
    river.position.set(RIVER_X - 100, -1.55, 0);
    this.group.add(river);

    // wooden boats
    const hull = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    this.boats = [[-300, -80], [-312, 40], [-296, 150], [-330, -180]].map(([x, z]) => {
      const g = new THREE.Group();
      const h = new THREE.Mesh(hull, new THREE.MeshStandardMaterial({ color: 0x4a2c18, roughness: 0.7, side: THREE.DoubleSide }));
      h.scale.set(1, 0.7, 4.4); h.position.y = 0.45;
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 2.4, 12, 1, true, -Math.PI / 2, Math.PI), new THREE.MeshStandardMaterial({ color: 0x8a7446, roughness: 0.9, side: THREE.DoubleSide }));
      roof.rotation.x = -Math.PI / 2; roof.position.y = 0.5;
      g.add(h, roof);
      g.position.set(x, -1.6, z);
      this.group.add(g);
      return g;
    });
  }

  update(dt, camera, tier) {
    const cx = camera.position.x, cz = camera.position.z;
    const slack = CHUNK * 0.71;
    for (const c of this.chunks.values()) {
      const d = Math.hypot(c.x - cx, c.z - cz) - slack;
      c.shellGroup.visible = d < tier.draw;
      c.detailGroup.visible = d < tier.detail;
      // only the blocks around the player need to be drawn a second time for shadows
      const near = d < 20, fine = near && tier.shadow >= 2048;
      if (c.near !== near) { c.near = near; for (const m of c.shellGroup.children) m.castShadow = !m.material.userData.noCast && near; }
      if (c.fine !== fine) { c.fine = fine; for (const m of c.detailGroup.children) m.castShadow = !m.material?.userData.noCast && fine; }
    }
    const lit = U.night.value * U.power.value;
    this.lampPoolMat.opacity = lit * 0.34;
    this.shopPoolMat.opacity = lit * 0.22;
    this.streakMat.uniforms.opacity.value = U.wet.value * lit * 0.55;
    this.streaks.visible = U.wet.value * lit > 0.02;
    this.fairyMat.color.setScalar((0.35 + U.night.value * 2.6) * (U.power.value * 0.95 + 0.05) * this.fairyBoost);
    for (const m of this.signGroup.children) if (m.userData.glowSign) m.material.emissiveIntensity = 0.04 + lit * 0.55;
    this.waterNormal.offset.x += dt * 0.012;
    this.waterNormal.offset.y += dt * 0.03;
    this.boats.forEach((b, i) => {
      b.position.z += dt * (i % 2 ? 0.8 : -0.6);
      if (b.position.z > 240) b.position.z = -240;
      if (b.position.z < -240) b.position.z = 240;
      b.position.y = -1.6 + Math.sin(U.time.value * 1.2 + i) * 0.05;
    });
  }
}

const UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
const POLE = new THREE.CylinderGeometry(0.13, 0.19, 8.6, 8);
const TRUNK = new THREE.CylinderGeometry(0.14, 0.24, 1, 7);
const WHEEL = new THREE.TorusGeometry(0.26, 0.04, 6, 16);
WHEEL.rotateY(Math.PI / 2);
const PURI = new THREE.IcosahedronGeometry(0.07, 0);
const UMBRELLA = new THREE.ConeGeometry(1.15, 0.4, 10, 1, true);
const CHIMNEY = new THREE.CylinderGeometry(1.1, 2, 30, 12);
