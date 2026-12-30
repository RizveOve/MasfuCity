import * as THREE from 'three';
import { rng } from '../core/util.js';
import { ROADS } from '../world/map.js';
import { CLOTHES } from '../world/buildings.js';

const MAX = 190;
const ROOT = new THREE.Matrix4(), LOCAL = new THREE.Matrix4(), OUT = new THREE.Matrix4();
const Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
const COL = new THREE.Color();
const SKIN = ['#8d5a3c', '#a06d4a', '#7a4a30', '#b8835c'];

// All townspeople share seven instanced meshes.
export class Crowd {
  constructor(scene) {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    const limb = (r, len) => { const g = new THREE.CapsuleGeometry(r, len, 3, 8); g.translate(0, -len / 2 - r * 0.3, 0); return g; };
    const torso = new THREE.LatheGeometry([[0.2, -0.3], [0.17, -0.05], [0.14, 0.12], [0.18, 0.36], [0.17, 0.47], [0.06, 0.56], [0, 0.57]].map(([x, y]) => new THREE.Vector2(x, y)), 10);
    torso.scale(1, 1, 0.68);
    const head = new THREE.SphereGeometry(0.112, 12, 10);
    head.scale(0.94, 1.1, 1);
    const hair = new THREE.SphereGeometry(0.122, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    hair.rotateX(-0.45);
    const make = (geo) => {
      const m = new THREE.InstancedMesh(geo, mat, MAX);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, COL);
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.castShadow = true;
      m.count = 0;
      scene.add(m);
      return m;
    };
    this.parts = { torso: make(torso), head: make(head), hair: make(hair), legL: make(limb(0.075, 0.7)), legR: make(limb(0.075, 0.7)), armL: make(limb(0.048, 0.48)), armR: make(limb(0.048, 0.48)) };
    this.people = [];
    this.walkers = [];
    this.r = rng(7);
    this.time = 0;
  }

  add(o) {
    const r = this.r;
    const p = {
      y: 0, h: 0, anim: 'idle', scale: r.range(0.92, 1.05), phase: r() * 6, visible: true,
      ...o,
      colors: {
        torso: r.pick(CLOTHES), legs: r.pick(['#2c3440', '#4a4036', '#1c2a4a', '#e8e2d0', '#5a5f66']),
        skin: r.pick(SKIN), hair: r() < 0.12 ? '#9a9690' : '#15100d', ...o.colors,
      },
    };
    this.people.push(p);
    return p;
  }

  remove(p) {
    const i = this.people.indexOf(p);
    if (i >= 0) this.people.splice(i, 1);
  }

  spawnWalkers(n) {
    for (let i = 0; i < n; i++) {
      const p = this.add({ x: 0, z: 0, anim: 'walk' });
      this.relocate(p, null);
      this.walkers.push(p);
    }
  }

  relocate(p, near) {
    const r = this.r;
    for (let tries = 0; tries < 40; tries++) {
      const road = r.pick(ROADS.slice(1));
      const i = r.int(0, road.pts.length - 2);
      const [ax, az] = road.pts[i], [bx, bz] = road.pts[i + 1];
      const t = r();
      const len = Math.hypot(bx - ax, bz - az);
      const side = r() < 0.5 ? -1 : 1;
      const off = road.w / 2 + r.range(0.5, 1.7);
      const x = ax + (bx - ax) * t - ((bz - az) / len) * side * off;
      const z = az + (bz - az) * t + ((bx - ax) / len) * side * off;
      if (near) { const d = Math.hypot(x - near.x, z - near.z); if (d < 30 || d > 85) continue; }
      Object.assign(p, { x, z, seg: { ax, az, bx, bz, len, side, off }, t: t * len, dir: r() < 0.5 ? -1 : 1, pace: r.range(0.8, 1.5), dodge: 0 });
      return;
    }
  }

  update(dt, focus, limit, threats) {
    this.time += dt;
    const active = Math.floor(limit * 0.75);
    this.walkers.forEach((p, i) => {
      p.visible = i < active;
      if (!p.visible || !p.seg) return;
      if (Math.hypot(p.x - focus.x, p.z - focus.z) > 100) this.relocate(p, focus);
      const s = p.seg;
      p.t += p.dir * p.pace * dt;
      if (p.t < 0 || p.t > s.len) p.dir *= -1;
      const ux = (s.bx - s.ax) / s.len, uz = (s.bz - s.az) / s.len;
      let off = s.off;
      // hop out of the way of fast traffic
      let scared = false;
      for (const th of threats) {
        if (Math.abs(th.speed) < 2.5) continue;
        const dx = th.x - p.x, dz = th.z - p.z;
        if (dx * dx + dz * dz < 25) { scared = true; break; }
      }
      p.dodge = Math.max(0, Math.min(1.6, p.dodge + (scared ? dt * 7 : -dt * 0.8)));
      off += p.dodge;
      p.x = s.ax + ux * p.t - uz * s.side * off;
      p.z = s.az + uz * p.t + ux * s.side * off;
      p.h = Math.atan2(ux * p.dir, uz * p.dir);
    });

    const near = [];
    for (const p of this.people) {
      if (!p.visible) continue;
      const d = (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2;
      if (d < 8100) near.push([d, p]);
    }
    near.sort((a, b) => a[0] - b[0]);
    const count = Math.min(near.length, limit + 40, MAX);
    for (let i = 0; i < count; i++) this.pose(i, near[i][1], near[i][0] < 900);
    for (const m of Object.values(this.parts)) {
      m.count = count;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
  }

  pose(i, p, close) {
    const t = this.time * (p.anim === 'walk' ? (p.pace || 1) * 4.4 : 2) + p.phase;
    const s = Math.sin(t);
    let hip = 0.86, legL = 0, legR = 0, armL = 0, armR = 0, lean = 0, splay = 0.1;
    switch (p.anim) {
      case 'walk': legL = s * 0.55; legR = -s * 0.55; armL = -s * 0.4; armR = s * 0.4; hip += Math.abs(Math.cos(t)) * 0.03; break;
      case 'sit': hip = 0.52; legL = legR = -1.45; armL = armR = -0.6; lean = 0.08; break;
      case 'wave': armR = -2.7 + Math.sin(t * 3) * 0.35; armL = -2.5 - Math.sin(t * 3) * 0.35; break;
      case 'bat': lean = 0.3; armL = armR = -0.7 - (p.swing || 0) * 1.9; legL = 0.2; legR = -0.25; splay = 0.05; break;
      case 'bowl': legL = s * 0.8; legR = -s * 0.8; armR = -(p.swing || 0) * 6.28; armL = -s * 0.4; break;
      case 'field': lean = 0.35; armL = armR = -0.5; legL = 0.18; legR = -0.18; break;
      default: armL = s * 0.05; armR = -s * 0.05; lean = s * 0.015;
    }
    ROOT.compose(V.set(p.x, p.y, p.z), Q.setFromEuler(E.set(0, p.h, 0)), S.setScalar(p.scale));
    const put = (mesh, x, y, z, rx, rz, color) => {
      LOCAL.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, 0, rz)), S.setScalar(1));
      mesh.setMatrixAt(i, OUT.multiplyMatrices(ROOT, LOCAL));
      mesh.setColorAt(i, COL.set(color));
    };
    const c = p.colors, P = this.parts;
    const lz = Math.sin(lean), ly = Math.cos(lean);
    put(P.torso, 0, hip + 0.3, 0, lean, 0, c.torso);
    put(P.head, 0, hip + 0.3 + 0.69 * ly, 0.69 * lz, lean * 0.4, 0, c.skin);
    put(P.hair, 0, hip + 0.3 + 0.71 * ly, 0.71 * lz - 0.008, lean * 0.4, 0, c.hair);
    put(P.legL, 0.09, hip + 0.02, 0, legL, 0, c.legs);
    put(P.legR, -0.09, hip + 0.02, 0, legR, 0, c.legs);
    put(P.armL, 0.21, hip + 0.3 + 0.43 * ly, 0.43 * lz, armL, splay, c.torso);
    put(P.armR, -0.21, hip + 0.3 + 0.43 * ly, 0.43 * lz, armR, -splay, c.torso);
  }
}
