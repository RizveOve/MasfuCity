import * as THREE from 'three';
import { rng, angleDiff, clamp } from '../core/util.js';
import { buildGraph } from '../world/map.js';
import { makeVehicle, mergeByMaterial, sitter } from './models.js';

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
const KINDS = {
  rickshaw: { share: 0.36, speed: [2.6, 4.2], lane: 0.34, r: 0.75, len: 2.5 },
  cng:      { share: 0.28, speed: [6, 8.5], lane: 0.24, r: 0.85, len: 2.8 },
  bike:     { share: 0.18, speed: [7, 10], lane: 0.18, r: 0.55, len: 2 },
  saloon:   { share: 0.1, speed: [6, 8.5], lane: 0.22, r: 1.05, len: 4.4 },
  bus:      { share: 0.08, speed: [5, 7], lane: 0.24, r: 1.35, len: 8.6 },
};
const POOL = 40;

// Left-hand traffic over the road graph.
export class Traffic {
  constructor(scene, audio) {
    this.audio = audio;
    this.graph = buildGraph();
    this.r = rng(1234);
    this.agents = [];
    this.meshes = {};
    this.count = 30;

    for (const [type, k] of Object.entries(KINDS)) {
      const n = Math.max(2, Math.round(k.share * POOL));
      const white = type === 'saloon' || type === 'bus' || type === 'bike';
      const v = makeVehicle(type, white ? '#ffffff' : undefined);
      if (type === 'rickshaw') sitter(v.group, 0, 0.98, 0.08, '#d8d2c4', { lean: 0.28 });
      if (type === 'cng') sitter(v.group, 0, 0.86, 0.2, '#5a6b7a');
      if (type === 'bike') sitter(v.group, 0, 0.84, -0.22, '#33415c', { lean: 0.3 });
      this.meshes[type] = mergeByMaterial(v.group).map((m) => {
        const inst = new THREE.InstancedMesh(m.geometry, m.material, n);
        inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        inst.frustumCulled = false;
        inst.castShadow = true;
        inst.receiveShadow = true;
        scene.add(inst);
        return inst;
      });
      const tints = type === 'saloon' ? ['#d8d8d4', '#8c2a2a', '#2a3d6a', '#b8b0a0', '#3d5a4a'] : type === 'bus' ? ['#c8302c', '#2a62a8', '#e8b21c', '#2f8f5b', '#d8d8d0'] : type === 'bike' ? ['#b4141e', '#14181c', '#1d4fa8'] : ['#ffffff'];
      for (let i = 0; i < n; i++) {
        const a = { type, k, x: 0, z: 0, h: 0, speed: 0, want: this.r.range(...k.speed), wait: 0, ghost: 0, slot: i, honk: this.r.range(3, 20) };
        const c = new THREE.Color(this.r.pick(tints));
        for (const m of this.meshes[type]) if (white) m.setColorAt(i, m.material.roughness < 0.3 && m.material.metalness < 0.5 ? c : WHITE);
        this.agents.push(a);
      }
    }
    // interleave types so a low traffic count still has variety
    this.agents.sort((a, b) => a.slot / this.meshes[a.type][0].count - b.slot / this.meshes[b.type][0].count);
    for (const a of this.agents) this.spawn(a, { x: -40, z: 40 }, 8, 190);
  }

  laneOffset(a, e) { return e.road.w * a.k.lane; }

  // Point on the left-hand lane, `s` metres along the edge from `from`.
  lanePoint(a, e, from, s) {
    const to = e.a === from ? e.b : e.a;
    const dx = (to.x - from.x) / e.len, dz = (to.z - from.z) / e.len;
    const off = this.laneOffset(a, e);
    return [from.x + dx * s + dz * off, from.z + dz * s - dx * off];
  }

  enter(a, e, from, s = 0) {
    a.edge = e;
    a.from = from;
    a.to = e.a === from ? e.b : e.a;
    const R = Math.min(7, e.len * 0.45);
    a.s = s;
    a.end = e.len - R;
    a.path = null;
  }

  turn(a) {
    const node = a.to;
    let options = node.edges.filter((e) => e !== a.edge);
    if (!options.length) options = [a.edge];
    const inx = node.x - a.from.x, inz = node.z - a.from.z;
    // prefer carrying straight on
    const weights = options.map((e) => {
      const o = e.a === node ? e.b : e.a;
      const dot = (inx * (o.x - node.x) + inz * (o.z - node.z)) / (a.edge.len * e.len);
      return dot > 0.8 ? 3 : dot > -0.5 ? 1.2 : 0.1;
    });
    let pick = this.r() * weights.reduce((x, y) => x + y, 0), i = 0;
    while (i < options.length - 1 && (pick -= weights[i]) > 0) i++;
    const e = options[i];
    const R = Math.min(7, e.len * 0.45);
    const p0 = [a.x, a.z], p2 = this.lanePoint(a, e, node, R);
    // control point where the two lane lines would meet
    const d1 = [inx / a.edge.len, inz / a.edge.len];
    const o = e.a === node ? e.b : e.a;
    const d2 = [(o.x - node.x) / e.len, (o.z - node.z) / e.len];
    const cross = d1[0] * d2[1] - d1[1] * d2[0];
    let c = [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2];
    if (Math.abs(cross) > 0.25) {
      const t = ((p2[0] - p0[0]) * d2[1] - (p2[1] - p0[1]) * d2[0]) / cross;
      if (t > 0 && t < 30) c = [p0[0] + d1[0] * t, p0[1] + d1[1] * t];
    } else if (e === a.edge) c = [node.x + d1[0] * 4, node.z + d1[1] * 4];
    const len = (Math.hypot(c[0] - p0[0], c[1] - p0[1]) + Math.hypot(p2[0] - c[0], p2[1] - c[1]) + Math.hypot(p2[0] - p0[0], p2[1] - p0[1])) / 2;
    a.path = { p0, c, p2, len: Math.max(1, len), t: 0, next: e, node, R };
  }

  spawn(a, focus, min, max) {
    for (let tries = 0; tries < 30; tries++) {
      const e = this.r.pick(this.graph.edges);
      if (e.len < 8 || (a.type === 'bus' && e.road.w < 8)) continue;
      const from = this.r() < 0.5 ? e.a : e.b;
      const s = this.r.range(1, e.len * 0.5);
      const [x, z] = this.lanePoint(a, e, from, s);
      const d = Math.hypot(x - focus.x, z - focus.z);
      if (d < min || d > max) continue;
      if (this.agents.some((o) => o !== a && Math.hypot(o.x - x, o.z - z) < 8)) continue;
      this.enter(a, e, from, s);
      a.x = x; a.z = z; a.speed = a.want * 0.5;
      a.h = Math.atan2(a.to.x - from.x, a.to.z - from.z);
      return;
    }
  }

  // obstacles: [{x,z,r}] of the player, rivals and so on
  update(dt, focus, obstacles, water) {
    const live = this.agents.slice(0, this.count);
    for (const a of live) {
      const d = Math.hypot(a.x - focus.x, a.z - focus.z);
      if (d > 210) this.spawn(a, focus, 70, 190);
      const fx = Math.sin(a.h), fz = Math.cos(a.h);
      let target = a.want * (water(a.x, a.z) > 0.25 ? 0.35 : 1);
      a.ghost = Math.max(0, a.ghost - dt);
      const look = (o, r) => {
        const dx = o.x - a.x, dz = o.z - a.z;
        const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
        if (ahead <= 0 || side > a.k.r + r + 0.25) return false;
        const gap = ahead - a.k.len / 2 - r;
        if (gap < 3 + a.speed * 0.8) target = Math.min(target, Math.max(0, (gap - 0.8) * 1.1));
        return gap < 2;
      };
      if (!a.ghost) for (const o of live) if (o !== a && Math.abs(o.x - a.x) < 16 && Math.abs(o.z - a.z) < 16) look(o, o.k.len * 0.42);
      let blockedByPlayer = false;
      for (const o of obstacles) if (look(o, o.r)) blockedByPlayer = true;

      a.speed += clamp(target - a.speed, -9 * dt, 3 * dt);
      a.speed = Math.max(0, a.speed);
      a.wait = a.speed < 0.3 ? a.wait + dt : 0;
      if (a.wait > 4 + (a.slot % 4)) { a.ghost = 2.5; a.wait = 0; }   // untangle gridlock
      a.honk -= dt * (blockedByPlayer ? 8 : 1);
      if (a.honk <= 0) {
        a.honk = 9 + this.r() * 25;
        if (d < 40) this.audio.horn(a.type, d);
      }

      let step = a.speed * dt;
      let nx = a.x, nz = a.z;
      if (!a.path) {
        a.s += step;
        [nx, nz] = this.lanePoint(a, a.edge, a.from, Math.min(a.s, a.end));
        if (a.s >= a.end) { a.x = nx; a.z = nz; this.turn(a); }
      } else {
        const p = a.path;
        p.t += step / p.len;
        const t = Math.min(1, p.t), u = 1 - t;
        nx = u * u * p.p0[0] + 2 * u * t * p.c[0] + t * t * p.p2[0];
        nz = u * u * p.p0[1] + 2 * u * t * p.c[1] + t * t * p.p2[1];
        if (p.t >= 1) this.enter(a, p.next, p.node, p.R);
      }
      // ease back onto the lane after being shoved
      const ox = (a.ox = (a.ox || 0) * Math.exp(-0.8 * dt)), oz = (a.oz = (a.oz || 0) * Math.exp(-0.8 * dt));
      const px = a.x - (a.pox || 0), pz = a.z - (a.poz || 0);
      if (step > 0.001 && Math.hypot(nx - px, nz - pz) > 0.001) {
        a.h += angleDiff(a.h, Math.atan2(nx - px, nz - pz)) * Math.min(1, dt * 8);
      }
      a.x = nx + ox; a.z = nz + oz; a.pox = ox; a.poz = oz;
    }
    this.draw();
  }

  draw() {
    const used = {};
    for (const a of this.agents.slice(0, this.count)) {
      const i = used[a.type] || 0;
      used[a.type] = i + 1;
      M4.compose(V.set(a.x, 0, a.z), Q.setFromEuler(E.set(0, a.h, 0)), ONE);
      for (const m of this.meshes[a.type]) m.setMatrixAt(i, M4);
    }
    for (const type in this.meshes) for (const m of this.meshes[type]) { m.count = used[type] || 0; m.instanceMatrix.needsUpdate = true; }
  }

  // Push the player's vehicle or body out of traffic. Returns impact speed.
  collide(body, offsets, radius) {
    let impact = 0;
    const fx = Math.sin(body.h), fz = Math.cos(body.h);
    for (const a of this.agents.slice(0, this.count)) {
      if (Math.abs(a.x - body.x) > 9 || Math.abs(a.z - body.z) > 9) continue;
      const ax = Math.sin(a.h), az = Math.cos(a.h);
      const half = Math.max(0, a.k.len / 2 - a.k.r);
      for (const off of offsets) {
        const px = body.x + fx * off, pz = body.z + fz * off;
        const t = clamp((px - a.x) * ax + (pz - a.z) * az, -half, half);
        const dx = px - (a.x + ax * t), dz = pz - (a.z + az * t);
        const d = Math.hypot(dx, dz), min = radius + a.k.r;
        if (d >= min || d < 1e-4) continue;
        const nx = dx / d, nz = dz / d, push = min - d;
        const share = body.vx === undefined ? 1 : a.type === 'bus' ? 0.95 : 0.65;
        body.x += nx * push * share; body.z += nz * push * share;
        a.ox = (a.ox || 0) - nx * push * (1 - share);
        a.oz = (a.oz || 0) - nz * push * (1 - share);
        a.speed *= 0.6;
        if (body.bounce) {
          const before = body.impact || 0;
          body.bounce(nx, nz);
          impact = Math.max(impact, (body.impact || 0) - before, body.impact || 0);
        }
      }
    }
    return impact;
  }
}

const WHITE = new THREE.Color(1, 1, 1);
