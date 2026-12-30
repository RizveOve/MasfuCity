import * as THREE from 'three';
import { rng } from '../core/util.js';
import { ZONES } from './map.js';
import { rgb } from './geo.js';
import { textSign, artTexture } from './textures.js';
import { CLOTHES } from './buildings.js';

const M4 = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const at = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) =>
  M4.compose(new THREE.Vector3(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

const SPHERE = new THREE.SphereGeometry(1, 10, 8);
const DOME = new THREE.LatheGeometry(
  [[1, 0], [1.04, 0.15], [1.02, 0.38], [0.93, 0.6], [0.76, 0.8], [0.52, 0.96], [0.27, 1.07], [0.09, 1.16], [0, 1.24]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
const DRUM = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
const OCT = new THREE.CylinderGeometry(1, 1.06, 1, 8);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 14);
const DEG = new THREE.LatheGeometry([[0, 0], [0.5, 0.02], [0.72, 0.3], [0.7, 0.7], [0.45, 0.92], [0.52, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 16);
const ARCH = (() => {
  const s = new THREE.Shape();
  s.moveTo(-0.5, 0); s.lineTo(-0.5, 0.65); s.quadraticCurveTo(-0.45, 0.95, 0, 1.1);
  s.quadraticCurveTo(0.45, 0.95, 0.5, 0.65); s.lineTo(0.5, 0);
  return new THREE.ShapeGeometry(s, 10);
})();

export function signMesh(parent, lines, x, y, z, w, ry, bg = '#0f6b4f', fg = '#fff2bf', glow = true) {
  const t = textSign(lines, bg, fg);
  const mat = new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.1, roughness: 0.6 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * 160) / 512), mat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  if (glow) m.userData.glowSign = true;
  parent.add(m);
  return m;
}

// ctx: { geo, detail, colliders, out, parent }
export function buildLandmarks(ctx) {
  market(ctx);
  krishi(ctx);
  school(ctx);
  mosque(ctx);
  cricket(ctx);
  wedding(ctx);
  supershop(ctx);
  biryani(ctx);
}

function wall({ geo, colliders }, x0, z0, x1, z1, h = 2, mat = 'side', col = [0.9, 0.86, 0.78]) {
  const len = Math.hypot(x1 - x0, z1 - z0), rot = Math.atan2(-(z1 - z0), x1 - x0);
  geo.box(mat, (x0 + x1) / 2, 0, (z0 + z1) / 2, len, h, 0.3, rot, col, { ao: 0.55 });
  geo.box('brick', (x0 + x1) / 2, h, (z0 + z1) / 2, len, 0.14, 0.42, rot);
  colliders.add((x0 + x1) / 2, (z0 + z1) / 2, len, 0.35, rot, h);
}

function produce({ detail }, x, z, r) {
  const hues = ['#c0392b', '#e67e22', '#27ae60', '#6c3483', '#f1c40f', '#b9770e', '#7dcea0'];
  const col = rgb(r.pick(hues));
  detail.box('wood', x, 0.55, z, 1.3, 0.18, 1, 0);
  detail.box('wood', x, 0, z, 1.1, 0.55, 0.8, 0, [0.6, 0.55, 0.5]);
  for (let i = 0; i < 16; i++) {
    const ring = i < 9 ? 0 : i < 14 ? 1 : 2;
    const k = 0.11;
    detail.add('paint', SPHERE, at(x + r.range(-0.45, 0.45) * (1 - ring * 0.3), 0.8 + ring * 0.13, z + r.range(-0.3, 0.3) * (1 - ring * 0.3), 0, k, k, k), col);
  }
}

function stallRow(ctx, x0, x1, z, r) {
  const { detail, colliders, out } = ctx;
  for (let x = x0; x <= x1; x += 4.2) {
    for (const px of [-1.7, 1.7]) detail.box('wood', x + px, 0, z, 0.12, 2.5, 0.12, 0);
    detail.quad('tin', [[x - 2, 2.35, z + 1.2], [x + 2, 2.35, z + 1.2], [x + 2, 2.75, z - 0.9], [x - 2, 2.75, z - 0.9]],
      [[0, 0], [2, 0], [2, 1], [0, 1]], r.pick([[0.85, 0.85, 0.9], [0.7, 0.4, 0.3], [0.3, 0.5, 0.6]]));
    produce(ctx, x - 0.8, z, r);
    produce(ctx, x + 0.8, z, r);
    out.people.push({ x: x + r.range(-1, 1), z: z - 0.9, h: 0, anim: 'idle' });
    if (r() < 0.6) out.people.push({ x: x + r.range(-1, 1), z: z + 1.3, h: Math.PI, anim: 'idle' });
    out.shopLights.push({ x, z: z + 0.6 });
    detail.box('tube', x, 2.3, z, 1.1, 0.06, 0.06, 0, [1, 1, 1], { bottom: true });
    colliders.add(x, z, 3.4, 1.1, 0, 2.5);
  }
}

function market(ctx) {
  const { geo, colliders, parent } = ctx;
  const r = rng(11);
  const [cx, cz] = ZONES.townhall.rect;
  geo.flat('paving', [[cx - 35, cz + 28], [cx + 35, cz + 28], [cx + 35, cz - 28], [cx - 35, cz - 28]], 0.05, 3);
  // two-storey market hall with arcades
  const hz = cz + 6;
  geo.box('stain', cx, 0, hz, 52, 8, 20, 0, [0.93, 0.85, 0.7], { ao: 0.6, top: 'roof' });
  geo.box('brick', cx, 8, hz, 52.6, 0.5, 20.6, 0);
  geo.box('side', cx, 8.5, hz, 18, 2.6, 8, 0, [0.93, 0.85, 0.7], { top: 'roof' });
  colliders.add(cx, hz, 52, 20, 0, 11);
  for (const [face, sgn] of [[hz - 10.02, -1], [hz + 10.02, 1]]) {
    for (let i = -11; i <= 11; i++) {
      const x = cx + i * 2.25;
      geo.add('glass', ARCH, at(x, 4.4, face, sgn > 0 ? 0 : Math.PI, 1.4, 2.5, 1), [1, 1, 1]);
      geo.add('plain', ARCH, at(x, 0.1, face, sgn > 0 ? 0 : Math.PI, 1.6, 2.9, 1), [0.05, 0.035, 0.025]);
    }
    geo.box('brick', cx, 3.6, face, 52.2, 0.3, 0.5, 0);
  }
  signMesh(parent, ['টাউন হল বাজার', 'TOWN HALL MARKET'], cx, 9.6, hz - 4.03, 13, Math.PI, '#8c1c3a');
  signMesh(parent, ['টাউন হল বাজার', 'TOWN HALL MARKET'], cx, 9.6, hz + 4.03, 13, 0, '#8c1c3a');
  stallRow(ctx, cx - 28, cx + 28, cz - 14, r);
  stallRow(ctx, cx - 24, cx + 24, cz - 22, r);
}

function krishi(ctx) {
  const { geo, detail, colliders, parent, out } = ctx;
  const r = rng(22);
  const [cx, cz] = ZONES.krishi.rect;
  geo.flat('dirt', [[cx - 22, cz + 38], [cx + 22, cz + 38], [cx + 22, cz - 38], [cx - 22, cz - 38]], 0.045, 4);
  for (let k = -2; k <= 2; k++) {
    const z = cz + k * 14;
    for (let i = -3; i <= 3; i++) for (const s of [-4, 4]) {
      geo.box('rust', cx + i * 5.5, 0, z + s, 0.2, 3.6, 0.2, 0);
      colliders.add(cx + i * 5.5, z + s, 0.3, 0.3, 0, 3.6);
    }
    for (const s of [-1, 1]) {
      const e = z + s * 5;
      const p = [[cx - 18, 3.4, e], [cx + 18, 3.4, e], [cx + 18, 4.8, z], [cx - 18, 4.8, z]];
      if (s < 0) p.reverse();
      geo.quad('tin', p, [[0, 0], [18, 0], [18, 3], [0, 3]], [0.78, 0.7, 0.62]);
    }
    for (let i = -2; i <= 2; i += 2) {
      produce(ctx, cx + i * 6, z - 1.5, r);
      produce(ctx, cx + i * 6 + 1.6, z + 1.5, r);
      out.people.push({ x: cx + i * 6 + 2, z: z - 1.2, h: r() * 6, anim: r() < 0.5 ? 'idle' : 'sit' });
      detail.box('tube', cx + i * 6, 3.2, z, 1.2, 0.06, 0.06, 0, [1, 1, 1], { bottom: true });
      out.shopLights.push({ x: cx + i * 6, z });
    }
  }
  signMesh(parent, ['কৃষি মার্কেট', 'KRISHI MARKET'], cx - 21, 4.4, cz, 9, -Math.PI / 2);
}

function school(ctx) {
  const { geo, detail, colliders, parent, out } = ctx;
  const r = rng(33);
  const [cx, cz, w, d] = ZONES.school.rect;
  geo.flat('grass', [[cx - w / 2, cz + d / 2], [cx + w / 2, cz + d / 2], [cx + w / 2, cz - d / 2], [cx - w / 2, cz - d / 2]], 0.04, 4);
  wall(ctx, cx - w / 2, cz - d / 2, cx + w / 2, cz - d / 2);
  wall(ctx, cx + w / 2, cz - d / 2, cx + w / 2, cz + d / 2);
  wall(ctx, cx - w / 2, cz + d / 2, cx + w / 2, cz + d / 2);
  // gate on the Tajmahal Road side
  wall(ctx, cx - w / 2, cz - d / 2, cx - w / 2, cz - 6);
  wall(ctx, cx - w / 2, cz + 6, cx - w / 2, cz + d / 2);
  for (const s of [-6, 6]) geo.box('brick', cx - w / 2, 0, cz + s, 0.8, 3.6, 0.8, 0);
  geo.box('brick', cx - w / 2, 3.6, cz, 0.6, 1.3, 13, 0);
  signMesh(parent, ['মাইলস্টোন স্কুল', 'MILESTONE SCHOOL'], cx - w / 2 - 0.32, 4.25, cz, 4.2, -Math.PI / 2, '#14406b');
  // classrooms in a U shape with open verandas
  const block = (x, z, bw, bd, rot) => {
    geo.box('side', x, 0, z, bw, 13, bd, rot, [0.96, 0.9, 0.76], { ao: 0.6, top: 'roof' });
    geo.box('brick', x, 13, z, bw + 0.6, 0.5, bd + 0.6, rot);
    colliders.add(x, z, bw, bd, rot, 13);
    const c = Math.cos(rot), s = Math.sin(rot);
    for (let f = 0; f < 4; f++) {
      const zz = bd / 2 + 0.55;
      geo.box('brick', x + zz * s, f * 3.2 + 3, z + zz * c, bw, 0.22, 1.1, rot, [1, 1, 1], { bottom: true });
      for (let lx = -bw / 2 + 1.8; lx < bw / 2 - 1; lx += 3) {
        const px = x + lx * c + (bd / 2 + 0.03) * s, pz = z - lx * s + (bd / 2 + 0.03) * c;
        geo.add('glass', ARCH, at(px, f * 3.2 + 0.7, pz, rot, 1.6, 1.7, 1), [1, 1, 1]);
      }
    }
  };
  block(cx + 8, cz - d / 2 + 7, 48, 10, 0);
  block(cx + w / 2 - 7, cz + 8, 38, 10, -Math.PI / 2);
  // flag
  detail.box('metal', cx - 8, 0, cz, 0.14, 7, 0.14, 0, [0.7, 0.7, 0.7]);
  detail.quad('paint', [[cx - 8, 5.6, cz], [cx - 5.6, 5.6, cz], [cx - 5.6, 7, cz], [cx - 8, 7, cz]], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.0, 0.16, 0.07]);
  for (const dz of [0.02, -0.02]) detail.add('paint', new THREE.CircleGeometry(0.42, 20), at(cx - 6.9, 6.3, cz + dz, dz > 0 ? 0 : Math.PI), [0.62, 0.01, 0.02]);
  for (let i = 0; i < 9; i++) out.people.push({ x: cx - 24 + r() * 26, z: cz + 4 + r() * 24, h: r() * 6, anim: 'idle', colors: { torso: '#f2f2ee', legs: '#1b2b52' }, scale: 0.72 });
}

function mosque(ctx) {
  // Scenery only: a garden wall keeps every vehicle and game activity outside.
  const { geo, colliders, parent } = ctx;
  const [cx, cz, w, d] = ZONES.mosque.rect;
  geo.flat('grass', [[cx - w / 2, cz + d / 2], [cx + w / 2, cz + d / 2], [cx + w / 2, cz - d / 2], [cx - w / 2, cz - d / 2]], 0.04, 4);
  const white = [0.98, 0.95, 0.88], trim = [0.74, 0.44, 0.34];
  wall(ctx, cx - w / 2, cz - d / 2, cx + w / 2, cz - d / 2, 1.6, 'white', white);
  wall(ctx, cx - w / 2, cz + d / 2, cx + w / 2, cz + d / 2, 1.6, 'white', white);
  wall(ctx, cx - w / 2, cz - d / 2, cx - w / 2, cz + d / 2, 1.6, 'white', white);
  wall(ctx, cx + w / 2, cz - d / 2, cx + w / 2, cz + d / 2, 1.6, 'white', white);
  const mz = cz + 2, BW = 30, BD = 14, H = 8;
  geo.box('brick', cx, 0, mz, BW + 6, 0.7, BD + 6, 0, [0.9, 0.8, 0.72]);
  geo.box('white', cx, 0.7, mz, BW, H, BD, 0, white, { ao: 0.75 });
  geo.box('white', cx, H + 0.5, mz, BW + 0.7, 0.45, BD + 0.7, 0, trim, { bottom: true });
  geo.box('white', cx, H + 0.95, mz, BW + 0.3, 0.6, BD + 0.3, 0, white);
  colliders.add(cx, mz, BW + 6, BD + 6, 0, 14);
  for (let i = -14; i <= 14; i++) for (const s of [-1, 1]) geo.box('white', cx + i, H + 1.55, mz + s * BD / 2, 0.45, 0.45, 0.25, 0, white);
  // three domes on the roof
  for (const [dx, rad] of [[-9, 3.4], [0, 4.1], [9, 3.4]]) {
    geo.add('white', DRUM, at(cx + dx, H + 2, mz, 0, rad, 1.4, rad), white);
    geo.add('white', DOME, at(cx + dx, H + 2.7, mz, 0, rad, rad * 0.92, rad), white);
    geo.add('metal', SPHERE, at(cx + dx, H + 2.7 + rad * 1.16, mz, 0, 0.26, 0.4, 0.26), [0.8, 0.6, 0.25]);
  }
  // four domed corner towers complete the seven
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = cx + sx * (BW / 2 + 0.6), z = mz + sz * (BD / 2 + 0.6);
    geo.add('white', OCT, at(x, 5.5, z, 0, 2, 10, 2), white);
    for (const y of [4, 8.6, 10.5]) geo.add('white', OCT, at(x, y, z, 0, 2.18, 0.3, 2.18), trim);
    geo.add('white', OCT, at(x, 11.3, z, 0, 1.6, 1.4, 1.6), white);
    geo.add('white', DOME, at(x, 12, z, 0, 1.75, 1.7, 1.75), white);
    geo.add('metal', SPHERE, at(x, 14.1, z, 0, 0.16, 0.3, 0.16), [0.8, 0.6, 0.25]);
  }
  // arched facade facing the road
  const fz = mz - BD / 2 - 0.04;
  for (const [dx, s] of [[-8.5, 1], [0, 1.3], [8.5, 1]]) {
    geo.add('white', ARCH, at(cx + dx, 0.7, fz, Math.PI, 4.4 * s, 5 * s, 1), trim);
    geo.add('plain', ARCH, at(cx + dx, 0.7, fz - 0.03, Math.PI, 3.2 * s, 4.2 * s, 1), [0.07, 0.05, 0.035]);
  }
  signMesh(parent, ['সাত গম্বুজ মসজিদ'], cx, 2.4, cz - d / 2 - 0.2, 6, Math.PI, '#0d4f3c', '#f6f0dc', false);
}

function cricket(ctx) {
  const { geo, detail, parent } = ctx;
  const [cx, cz, w, d] = ZONES.cricket.rect;
  geo.flat('dirt', [[cx - w / 2, cz + d / 2], [cx + w / 2, cz + d / 2], [cx + w / 2, cz - d / 2], [cx - w / 2, cz - d / 2]], 0.045, 4);
  geo.flat('paving', [[cx - 1.4, cz + 10], [cx + 1.4, cz + 10], [cx + 1.4, cz - 10], [cx - 1.4, cz - 10]], 0.06, 3);
  for (const s of [-9, 9]) for (const o of [-0.22, 0, 0.22]) detail.box('wood', cx + o, 0, cz + s, 0.06, 0.75, 0.06, 0);
  wall(ctx, cx - w / 2, cz - d / 2, cx - w / 2, cz + d / 2, 1.4, 'brick', [1, 1, 1]);
  wall(ctx, cx - w / 2, cz + d / 2, cx + w / 2, cz + d / 2, 1.4, 'brick', [1, 1, 1]);
  signMesh(parent, ['খেলার মাঠ', 'ময়লা ফেলবেন না'], cx - w / 2 + 0.2, 1, cz, 3.4, Math.PI / 2, '#f5f1e6', '#b3122a', false);
}

function wedding(ctx) {
  const { geo, detail, colliders, parent, out } = ctx;
  const r = rng(44);
  const [cx, cz, w, d] = ZONES.wedding.rect;
  geo.flat('paving', [[cx - w / 2, cz + d / 2], [cx + w / 2, cz + d / 2], [cx + w / 2, cz - d / 2], [cx - w / 2, cz - d / 2]], 0.05, 3);
  // family house
  geo.box('side', cx - 9, 0, cz, 14, 13, 30, 0, [0.95, 0.8, 0.78], { ao: 0.6, top: 'roof' });
  colliders.add(cx - 9, cz, 14, 30, 0, 13);
  for (let f = 0; f < 4; f++) for (let z = -12; z <= 12; z += 4) {
    const x = cx - 1.96;
    geo.quad('f0', [[x, f * 3.2 + 0.9, cz + z + 1.2], [x, f * 3.2 + 0.9, cz + z - 1.2], [x, f * 3.2 + 3, cz + z - 1.2], [x, f * 3.2 + 3, cz + z + 1.2]],
      [[0.02, 0.02], [0.23, 0.02], [0.23, 0.23], [0.02, 0.23]]);
  }
  // shamiana tent
  const tx = cx + 7;
  for (const x of [-7, 0, 7]) for (const z of [-11, 11]) {
    detail.box('wood', tx + x, 0, cz + z, 0.14, 4, 0.14, 0);
    colliders.add(tx + x, cz + z, 0.2, 0.2, 0, 4);
  }
  const reds = [rgb('#c2203a'), rgb('#f0b32a'), rgb('#2f8f5b')];
  for (let i = 0; i < 14; i++) {
    const x0 = tx - 7 + i, x1 = x0 + 1, col = reds[i % 3];
    detail.quad('paint', [[x0, 4, cz + 11], [x1, 4, cz + 11], [x1, 4.6, cz], [x0, 4.6, cz]], [[0, 0], [1, 0], [1, 1], [0, 1]], col);
    detail.quad('paint', [[x0, 4.6, cz], [x1, 4.6, cz], [x1, 4, cz - 11], [x0, 4, cz - 11]], [[0, 0], [1, 0], [1, 1], [0, 1]], col);
  }
  // flower gate
  const gx = cx + w / 2 - 1;
  for (const s of [-3.4, 3.4]) { geo.box('paint', gx, 0, cz + s, 0.8, 4.6, 0.8, 0, rgb('#b3122a')); colliders.add(gx, cz + s, 0.8, 0.8, 0, 4.6); }
  geo.box('paint', gx, 4.6, cz, 0.7, 1, 7.6, 0, rgb('#b3122a'));
  for (let i = 0; i < 110; i++) {
    const t = i / 109;
    const side = t < 0.33, mid = t < 0.66;
    const y = side ? t * 3 * 4.6 : mid ? 4.55 : (1 - t) * 3 * 4.6;
    const z = side ? -3.4 : mid ? -3.4 + (t - 0.33) * 3 * 6.8 : 3.4;
    detail.add('paint', SPHERE, at(gx + 0.45, y, cz + z + r.range(-0.3, 0.3), 0, 0.13, 0.13, 0.13), rgb(r.pick(['#ff9a1f', '#ffd21f', '#ffffff', '#e8305a'])));
  }
  signMesh(parent, ['শুভ বিবাহ', 'রিমি ও সাকিব'], gx + 0.42, 5.1, cz, 3, Math.PI / 2, '#8c1c3a', '#ffe9a8');
  // strings of little lamps
  const colors = ['#ff3b3b', '#ffd23f', '#35ff8c', '#3fb6ff', '#ff6ee7'];
  const run = (a, b, n, sag) => {
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      out.fairy.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag, z: a[2] + (b[2] - a[2]) * t, color: colors[out.fairy.length % 5] });
    }
  };
  for (let z = -11; z <= 11; z += 5.5) run([cx - 2, 9, cz + z], [tx + 7, 4.1, cz + z], 36, 0.8);
  run([tx + 7, 4.1, cz - 11], [tx + 7, 4.1, cz + 11], 50, 0.3);
  for (let i = 0; i < 20; i++) {
    out.people.push({ x: tx + r.range(-6, 6), z: cz + r.range(-10, 10), h: r() * 6, anim: r() < 0.3 ? 'wave' : 'idle', colors: { torso: r.pick(CLOTHES) } });
  }
  for (let i = -5; i <= 5; i += 2.5) detail.box('paint', tx + i, 0, cz - 7, 1.4, 0.8, 1.4, 0, rgb('#f2efe6'));
}

function supershop(ctx) {
  const { geo, detail, colliders, parent, out } = ctx;
  const [cx, cz] = ZONES.supershop.rect;
  geo.box('white', cx, 0, cz, 20, 7.5, 15, 0, [1, 0.97, 0.97], { ao: 0.7, top: 'roof' });
  colliders.add(cx, cz, 20, 15, 0, 8);
  const z = cz + 7.53;
  for (let i = 0; i < 6; i++) {
    const x = cx - 9 + i * 3;
    geo.quad('shop', [[x, 0.1, z], [x + 2.9, 0.1, z], [x + 2.9, 3.2, z], [x, 3.2, z]], [[(i % 3) / 4, 0.5], [(i % 3) / 4 + 0.25, 0.5], [(i % 3) / 4 + 0.25, 1], [(i % 3) / 4, 1]]);
    detail.box('metal', x, 0, z + 0.05, 0.1, 3.3, 0.1, 0, [0.8, 0.8, 0.82]);
    detail.box('tube', x + 1.5, 3.35, z + 0.3, 2.2, 0.08, 0.08, 0, [1, 1, 1], { bottom: true });
    out.shopLights.push({ x: x + 1.5, z: z + 1.8 });
  }
  geo.box('paint', cx, 3.5, z, 20.2, 2.8, 0.4, 0, rgb('#c8102e'), { bottom: true });
  signMesh(parent, ['ময়না সুপার শপ', 'MOYNA SUPER SHOP · সব ৯৯ টাকা'], cx, 4.9, z + 0.23, 9, 0, '#c8102e', '#ffffff');
}

function biryani(ctx) {
  const { geo, detail, colliders, parent, out } = ctx;
  const [cx, cz] = ZONES.biryani.rect;
  geo.box('side', cx, 0, cz - 2, 20, 7, 9, 0, [0.95, 0.78, 0.5], { ao: 0.6, top: 'roof' });
  colliders.add(cx, cz - 2, 20, 9, 0, 7);
  const z = cz + 2.53;
  for (let i = 0; i < 4; i++) {
    const x = cx - 8 + i * 4;
    geo.quad('shop', [[x, 0.1, z], [x + 3.8, 0.1, z], [x + 3.8, 2.8, z], [x, 2.8, z]], [[0.25, 0], [0.5, 0], [0.5, 0.5], [0.25, 0.5]]);
    detail.box('tube', x + 2, 2.85, z + 0.3, 1.6, 0.07, 0.07, 0, [1, 1, 1], { bottom: true });
    out.shopLights.push({ x: x + 2, z: z + 1.5 });
  }
  for (let i = 0; i < 3; i++) {
    const x = cx - 6 + i * 2;
    detail.box('brick', x, 0, z + 1.1, 1.2, 0.4, 1.2, 0);
    detail.add('metal', DEG, at(x, 0.4, z + 1.1, 0, 0.85, 0.85, 0.85), [0.75, 0.7, 0.62]);
    detail.add('paint', SPHERE, at(x, 1.24, z + 1.1, 0, 0.5, 0.16, 0.5), rgb('#b3122a'));
    colliders.add(x, z + 1.1, 1.3, 1.3, 0, 1.3);
  }
  out.people.push({ x: cx - 1, z: z + 1, h: 0, anim: 'idle', colors: { torso: '#e8e2d0' } });
  out.steam.push({ x: cx - 4, y: 1.5, z: z + 1.1 });
  signMesh(parent, ['নানুর কাচ্চি ঘর', "NANU'S KACCHI GHOR"], cx, 4.3, z + 0.06, 9, 0, '#7a1010', '#ffdf7e');
}

// Uncle's garage, rebuilt whenever a restoration stage is bought (0..5).
export function buildGarage(stage, geo, parent) {
  const [cx, cz] = ZONES.garage.rect;
  const bright = stage >= 1;
  const wallCol = bright ? [0.45, 0.72, 0.68] : [0.6, 0.55, 0.48];
  geo.flat('roof', [[cx - 14, cz + 12], [cx + 14, cz + 12], [cx + 14, cz - 12], [cx - 14, cz - 12]], 0.055, 3, bright ? [0.95, 0.95, 0.95] : [0.55, 0.5, 0.45]);
  const bz = cz - 6;
  const mat = bright ? 'side' : 'stain';
  geo.box(mat, cx, 0, bz - 4.5, 22, 5, 0.4, 0, wallCol, { ao: 0.6 });
  geo.box(mat, cx - 11, 0, bz, 0.4, 5, 9.4, 0, wallCol, { ao: 0.6 });
  geo.box(mat, cx + 11, 0, bz, 0.4, 5, 9.4, 0, wallCol, { ao: 0.6 });
  for (const x of [-4, 4]) geo.box('rust', cx + x, 0, bz + 4.5, 0.25, 4.6, 0.25, 0, stage >= 2 ? [0.4, 0.4, 0.45] : [1, 1, 1]);
  geo.quad('tin', [[cx - 11.6, 4.6, bz + 5.6], [cx + 11.6, 4.6, bz + 5.6], [cx + 11.6, 5.5, bz - 5], [cx - 11.6, 5.5, bz - 5]],
    [[0, 0], [12, 0], [12, 4], [0, 4]], stage >= 2 ? [0.35, 0.6, 0.85] : [0.7, 0.42, 0.28]);
  geo.box('wood', cx - 8, 0, bz - 3, 4, 1, 1.4, 0);
  if (stage < 1) {
    const r = rng(5);
    for (let i = 0; i < 26; i++) geo.box(r() < 0.5 ? 'rust' : 'wood', cx + r.range(-10, 10), 0, bz + r.range(-4, 1), r.range(0.3, 1.4), r.range(0.15, 0.8), r.range(0.3, 1), r() * 3);
  } else {
    for (let i = 0; i < 5; i++) geo.add('plain', new THREE.TorusGeometry(0.42, 0.16, 8, 16), at(cx + 9.4, 0.18 + i * 0.3, bz - 3, 0, 1, 1, 1, Math.PI / 2), [0.015, 0.015, 0.015]);
  }
  if (stage >= 4) {
    geo.box('paint', cx - 8, 1, bz - 3.4, 3.4, 1.3, 0.5, 0, rgb('#c8313f'));
    for (const x of [2.2, 5.8]) geo.box('paint', cx + x, 0, bz - 0.5, 0.35, 3, 0.35, 0, rgb('#e8a317'));
    geo.box('metal', cx + 4, 0.25, bz - 0.5, 4, 0.14, 2.2, 0, [0.6, 0.6, 0.62]);
  }
  signMesh(parent, stage >= 3 ? ['মাসফু অটো ওয়ার্কস', 'MASFU AUTO WORKS'] : ['চাচার গ্যারেজ', "UNCLE'S GARAGE"],
    cx, 5.35, bz + 5.75, stage >= 3 ? 11 : 8, 0, stage >= 3 ? '#8c1c3a' : '#5a4632', stage >= 3 ? '#ffe27a' : '#cfc4a8', stage >= 3);
  if (stage >= 3) for (let x = -10; x <= 10; x += 2) geo.box('tube', cx + x, 4.5, bz + 5.5, 1, 0.07, 0.07, 0, [1, 1, 1], { bottom: true });
  if (stage >= 5) {
    ['peacock', 'lotus', 'river'].forEach((a, i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshStandardMaterial({ map: artTexture(a), roughness: 0.55 }));
      m.position.set(cx - 6.6 + i * 6.6, 2.6, bz - 4.27);
      parent.add(m);
    });
  }
}

export const GARAGE_WALLS = () => {
  const [cx, cz] = ZONES.garage.rect;
  const bz = cz - 6;
  return [[cx, bz - 4.5, 22, 0.5], [cx - 11, bz, 0.5, 9.4], [cx + 11, bz, 0.5, 9.4], [cx - 8, bz - 3, 4, 1.5]];
};
