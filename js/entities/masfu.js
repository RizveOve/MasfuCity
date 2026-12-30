import * as THREE from 'three';
import { part, ball, mergeByMaterial } from './models.js';
import { damp, angleDiff } from '../core/util.js';

// Masfu: teal kameez, mustard orna, long braid. A small jointed rig animated in code.
export class Masfu {
  constructor(scene) {
    const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
    const skinM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    const skin = '#b07450', hair = '#17100c', kameez = '#0f7f7a', trim = '#e8b02a', salwar = '#efe4cd', orna = '#d9481f';
    const root = (this.root = new THREE.Group());
    scene.add(root);
    const body = (this.body = new THREE.Group());
    root.add(body);
    const joint = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
    const P = (parent, geo, color, x, y, z, rx, ry, rz, mat = cloth) => part(parent, geo, mat, color, x, y, z, rx, ry, rz);
    const lathe = (pts) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 18);
    const limb = (r, len) => { const g = new THREE.CapsuleGeometry(r, len, 4, 10); g.translate(0, -len / 2, 0); return g; };

    this.hips = joint(body, 0, 0.92, 0);
    this.spine = joint(this.hips, 0, 0, 0);
    P(this.spine, lathe([[0.245, -0.36], [0.2, -0.16], [0.14, 0.08], [0.128, 0.18], [0.158, 0.34], [0.165, 0.43], [0.12, 0.52], [0.052, 0.56], [0.0, 0.565]]), kameez, 0, 0, 0).scale.z = 0.72;
    P(this.spine, new THREE.TorusGeometry(0.242, 0.012, 5, 28), trim, 0, -0.35, 0, Math.PI / 2).scale.y = 0.72;
    P(this.spine, new THREE.TorusGeometry(0.135, 0.014, 5, 24), trim, 0, 0.1, 0, Math.PI / 2).scale.y = 0.74;
    // orna draped across both shoulders, tails behind
    P(this.spine, new THREE.TorusGeometry(0.135, 0.036, 8, 22, Math.PI * 1.25), orna, 0, 0.45, 0.03, -1.05, 0, -Math.PI * 0.125 - Math.PI * 0.5 + Math.PI);
    this.tails = [[-0.115, 0.66], [0.115, 0.48]].map(([x, len]) => {
      const t = joint(this.spine, x, 0.49, -0.105);
      const g = new THREE.PlaneGeometry(0.085, len, 2, 6); g.translate(0, -len / 2, 0);
      const gp = g.attributes.position;
      for (let i = 0; i < gp.count; i++) {
        const k = -gp.getY(i) / len;               // gathered at the shoulder, flaring and curving below
        gp.setX(i, gp.getX(i) * (0.65 + k * 0.8) + Math.sign(x) * k * k * 0.05);
        gp.setZ(i, -Math.sin(k * 7) * 0.012 - k * 0.03 + Math.abs(gp.getX(i)) * 0.2);
      }
      g.computeVertexNormals();
      const hem = new THREE.PlaneGeometry(0.125, 0.022); hem.translate(Math.sign(x) * 0.05, -len, -Math.sin(7) * 0.012 - 0.033);
      P(t, hem, trim, 0, 0, 0).material = this.hemMat ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
      const m = P(t, g, orna, 0, 0, 0);
      m.material = this.ornaMat ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
      return t;
    });

    const head = (this.head = joint(this.spine, 0, 0.56, 0));
    P(head, new THREE.CylinderGeometry(0.04, 0.047, 0.09, 10), skin, 0, 0.02, 0, 0, 0, 0, skinM);
    P(head, ball(0.108, 20), skin, 0, 0.155, 0.005, 0, 0, 0, skinM).scale.set(0.92, 1.1, 0.97);
    P(head, new THREE.SphereGeometry(0.118, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), hair, 0, 0.168, -0.004, -0.42);
    P(head, ball(0.108, 16), hair, 0, 0.15, -0.038).scale.set(1.02, 1.12, 0.85);
    for (const s of [-0.036, 0.036]) {
      P(head, ball(0.012, 8), '#f4efe8', s, 0.163, 0.099, 0, 0, 0, skinM);
      P(head, ball(0.0075, 8), '#201008', s, 0.163, 0.109, 0, 0, 0, skinM);
      P(head, new THREE.BoxGeometry(0.038, 0.006, 0.008), hair, s, 0.19, 0.103, 0, 0, s * -2.2);
    }
    P(head, ball(0.016, 8), skin, 0, 0.14, 0.107, 0, 0, 0, skinM);
    P(head, ball(0.022, 10), '#8e3a36', 0, 0.104, 0.092, 0, 0, 0, skinM).scale.set(1.2, 0.42, 0.55);
    P(head, ball(0.007, 6), '#c8102e', 0, 0.21, 0.102);
    for (const s of [-0.108, 0.108]) P(head, ball(0.013, 8), trim, s, 0.115, 0);
    this.braid = joint(head, 0, 0.1, -0.11);
    for (let i = 0; i < 9; i++) P(this.braid, ball(0.048 - i * 0.0032, 10), hair, (i % 2 ? 0.01 : -0.01), -i * 0.056, -0.012 - Math.sin(i / 8 * 1.6) * 0.03).scale.y = 1.25;
    P(this.braid, ball(0.028, 8), '#c8102e', 0, -0.5, -0.04);

    this.arms = [-1, 1].map((s) => {
      const sh = joint(this.spine, s * 0.185, 0.45, 0);
      P(sh, ball(0.06, 10), kameez, 0, -0.01, 0);
      P(sh, limb(0.047, 0.24), kameez, 0, 0, 0);
      const el = joint(sh, 0, -0.27, 0);
      P(el, limb(0.032, 0.22), skin, 0, 0, 0, 0, 0, 0, skinM);
      P(el, ball(0.036, 10), skin, 0, -0.26, 0.005, 0, 0, 0, skinM).scale.set(0.7, 1.25, 1);
      for (const y of [-0.17, -0.19]) P(el, new THREE.TorusGeometry(0.036, 0.006, 4, 14), trim, 0, y, 0, Math.PI / 2);
      return { sh, el, s };
    });
    this.legs = [-1, 1].map((s) => {
      const hip = joint(this.hips, s * 0.095, -0.02, 0);
      P(hip, limb(0.083, 0.36), salwar, 0, 0, 0);
      const knee = joint(hip, 0, -0.42, 0);
      P(knee, new THREE.CylinderGeometry(0.07, 0.046, 0.4, 12), salwar, 0, -0.19, 0);
      P(knee, new THREE.TorusGeometry(0.047, 0.01, 5, 14), trim, 0, -0.38, 0, Math.PI / 2);
      P(knee, ball(0.055, 10), '#5a2c1a', 0, -0.455, 0.045).scale.set(0.85, 0.6, 1.8);
      return { hip, knee, s };
    });
    // merge each joint's pieces to keep draw calls low
    const joints = [this.spine, head, this.braid, ...this.arms.flatMap((a) => [a.sh, a.el]), ...this.legs.flatMap((l) => [l.hip, l.knee])];
    for (const j of joints) {
      const skip = new Set(j.children.filter((c) => c.isGroup));
      for (const m of mergeByMaterial(j, skip)) j.add(m);
    }

    this.x = 0; this.z = 0; this.h = 0; this.y = 0;
    this.phase = 0;
    this.speed = 0;
  }

  set visible(v) { this.root.visible = v; }

  // On foot. move = {x, z} world direction with length 0..1
  walk(dt, move, run, colliders, depth) {
    const len = Math.min(1, Math.hypot(move.x, move.z));
    let target = 0;
    if (len > 0.12) {
      target = (run || len > 0.92 ? 6.2 : 2.2 + len) * Math.max(0.35, 1 - depth);
      const want = Math.atan2(move.x, move.z);
      this.h += angleDiff(this.h, want) * Math.min(1, dt * 12);
    }
    this.speed = damp(this.speed, target, 10, dt);
    this.x += Math.sin(this.h) * this.speed * dt;
    this.z += Math.cos(this.h) * this.speed * dt;
    colliders.resolve(this, 0.32);
    this.y = 0;
    this.animate(dt, this.speed > 0.15 ? (this.speed > 3.6 ? 'run' : 'walk') : 'idle');
  }

  animate(dt, pose, pedalPhase = 0) {
    this.phase += dt * (pose === 'run' ? 10.5 : pose === 'walk' ? this.speed * 3.1 : 1.6);
    const p = this.phase, s = Math.sin(p);
    let hipY = 0.92, lean = 0;
    for (const l of this.legs) {
      let hx = 0, kx = 0;
      const w = s * l.s;
      if (pose === 'walk') { hx = w * 0.55; kx = Math.max(0, Math.cos(p) * l.s) * 0.85; }
      else if (pose === 'run') { hx = w * 0.95 - 0.15; kx = 0.25 + Math.max(0, Math.cos(p) * l.s) * 1.5; }
      else if (pose === 'sit') { hx = -1.5; kx = 1.45; }
      else if (pose === 'pedal') { const q = Math.sin(pedalPhase + (l.s > 0 ? Math.PI : 0)); hx = -0.95 - q * 0.35; kx = 1.0 + q * 0.45; }
      else if (pose === 'ride') { hx = -1.25; kx = 1.35; }
      l.hip.rotation.set(hx, 0, pose === 'ride' ? l.s * 0.22 : 0);
      l.knee.rotation.x = kx;
    }
    for (const a of this.arms) {
      let sx = 0, ex = -0.12, sz = a.s * 0.09;
      if (pose === 'walk') { sx = -s * a.s * 0.45 * -1; ex = -0.3; }
      else if (pose === 'run') { sx = s * a.s * 0.85; ex = -1.35; }
      else if (pose === 'pedal') { sx = -0.95; ex = -0.45; }
      else if (pose === 'ride') { sx = -0.85; ex = -0.4; }
      else if (pose === 'sit') { sx = -0.8; ex = -0.6; }
      else sx = Math.sin(p) * 0.02;
      a.sh.rotation.set(sx, 0, sz);
      a.el.rotation.x = ex;
    }
    if (pose === 'walk') { hipY += Math.abs(Math.cos(p)) * 0.035; lean = 0.04; }
    else if (pose === 'run') { hipY += Math.abs(Math.cos(p)) * 0.08; lean = 0.22; }
    else if (pose === 'pedal') lean = 0.3;
    else if (pose === 'ride') lean = 0.34;
    else if (pose === 'idle') hipY += Math.sin(p) * 0.004;
    this.hips.position.y = hipY;
    this.spine.rotation.x = lean;
    this.head.rotation.x = -lean * 0.6;
    const flutter = Math.min(1, this.speed / 6);
    this.tails.forEach((t, i) => { t.rotation.x = 0.06 + flutter * 0.85 + Math.sin(p * 2 + i) * flutter * 0.15 - lean; });
    this.braid.rotation.x = flutter * 0.45 - lean * 0.5;
    this.braid.rotation.z = Math.sin(p) * flutter * 0.18;
  }

  place() {
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.set(0, this.h, 0);
    this.body.position.set(0, 0, 0);
  }

  // Glue the rig to a vehicle seat.
  ride(dt, v) {
    const m = v.model;
    this.visible = m.pose !== 'hidden';
    const [sx, sy, sz] = m.seat;
    this.x = v.x; this.z = v.z; this.h = v.h; this.speed = Math.abs(v.speed);
    this.animate(dt, m.pose === 'hidden' ? 'sit' : m.pose, v.pedal);
    this.root.position.set(v.x, v.y, v.z);
    this.root.rotation.set(0, v.h, v.roll, 'YXZ');
    this.body.position.set(sx, sy - 0.88, sz);
  }
}
