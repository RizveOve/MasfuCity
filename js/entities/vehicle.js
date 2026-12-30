import * as THREE from 'three';
import { makeVehicle, DEFAULT_COLORS } from './models.js';
import { clamp, damp, angleDiff } from '../core/util.js';
import { BOUNDS } from '../world/map.js';

// Each machine has its own character. Speeds in m/s, radius is the tightest turn in metres.
export const HANDLING = {
  rickshaw: { name: 'Cycle Rickshaw', bn: 'রিকশা', max: 7.5, accel: 2.3, brake: 6, rev: 1.6, radius: 3.0, grip: 10, lat: 6, steer: 7, lean: -0.035, wade: 0.85 },
  cng:      { name: 'CNG Auto', bn: 'সিএনজি', max: 15.5, accel: 4.8, brake: 10, rev: 3.5, radius: 3.4, grip: 7, lat: 7.5, steer: 9, lean: -0.075, wade: 0.5 },
  bike:     { name: 'Motorbike', bn: 'মোটরবাইক', max: 27, accel: 9.5, brake: 14, rev: 1.5, radius: 3.6, grip: 9, lat: 11, steer: 8, lean: 0.55, wade: 0.45 },
  saloon:   { name: 'Old Saloon', bn: 'পুরনো গাড়ি', max: 24, accel: 5.5, brake: 11, rev: 6, radius: 5.6, grip: 5.5, lat: 8, steer: 6, lean: -0.03, wade: 0.55 },
  royce:    { name: 'Rolls-Royce', bn: 'রোলস রয়েস', max: 31, accel: 5.8, brake: 10.5, rev: 5, radius: 7.4, grip: 4.2, lat: 7, steer: 3.2, lean: -0.018, wade: 0.6 },
  ferrari:  { name: 'Ferrari', bn: 'ফেরারি', max: 46, accel: 13, brake: 20, rev: 6, radius: 5.8, grip: 12, lat: 13, steer: 12, lean: -0.008, wade: 0.35 },
};

export class Vehicle {
  constructor(type, scene, x, z, h, opts = {}) {
    this.type = type;
    this.spec = HANDLING[type];
    this.scene = scene;
    this.x = x; this.z = z; this.h = h;
    this.y = 0;
    this.vx = 0; this.vz = 0;
    this.speed = 0;
    this.steer = 0;
    this.roll = 0; this.pitch = 0;
    this.pedal = 0;
    this.stalled = false;
    this.driven = false;
    this.upgrades = opts.upgrades || { speed: 0, handling: 0 };
    this.holder = new THREE.Group();
    scene.add(this.holder);
    this.build(opts.color, opts.art);
    this.sync(0);
  }

  build(color, art) {
    if (this.model) {
      this.holder.remove(this.model.group);
      this.model.group.traverse((o) => o.geometry?.dispose());
    }
    this.color = color || DEFAULT_COLORS[this.type];
    this.art = art;
    this.model = makeVehicle(this.type, this.color, art);
    this.holder.add(this.model.group);
    this.radius = this.model.width / 2 + 0.08;
    const half = Math.max(0, this.model.length / 2 - this.radius);
    this.offsets = half < 0.25 ? [0] : half > 1.6 ? [-half, -half / 3, half / 3, half] : [-half, 0, half];
  }

  get forward() { return [Math.sin(this.h), Math.cos(this.h)]; }

  // ctrl: {steer -1..1 (right positive), gas, brake}; env: {colliders, wet, water}
  update(dt, ctrl, env) {
    const s = this.spec;
    const up = this.upgrades;
    const max = s.max * (1 + up.speed * 0.09);
    const accel = s.accel * (1 + up.speed * 0.12);
    const [fx, fz] = this.forward;
    let along = this.vx * fx + this.vz * fz;
    let side = this.vx * fz - this.vz * fx;

    const depth = env.water(this.x, this.z);
    this.stalled = depth > s.wade;
    const wade = clamp(1 - depth / (s.wade + 0.12), 0.12, 1);

    const gas = ctrl.gas && !this.stalled;
    if (this.type === 'rickshaw' && gas) this.pedal += dt * (3 + Math.abs(along) * 1.1);
    const stroke = this.type === 'rickshaw' ? 0.65 + 0.6 * Math.abs(Math.sin(this.pedal)) : 1;
    if (gas) {
      if (along < -0.3) along += s.brake * dt;
      else along += accel * stroke * Math.max(0, 1 - (Math.max(0, along) / (max * wade)) ** 2) * dt;
    }
    if (ctrl.brake) {
      if (along > 0.35) along = Math.max(0, along - s.brake * (1 - env.wet * 0.3) * dt);
      else along = Math.max(-s.rev, along - accel * 0.7 * dt);
    }
    // rolling and water drag
    const drag = (gas || ctrl.brake ? 0.04 : 0.35) + depth * 1.6 + (this.driven ? 0 : 4);
    along *= Math.exp(-drag * dt);
    if (!gas && !ctrl.brake && Math.abs(along) < 0.15) along = 0;
    if (along > max * wade) along = damp(along, max * wade, 2, dt);

    const grip = s.grip * (1 + up.handling * 0.15) * (1 - env.wet * 0.38);
    // stabbing the brake while turning at speed lets the tail step out
    const sliding = ctrl.brake && Math.abs(ctrl.steer) > 0.5 && along > 8;
    side *= Math.exp(-(sliding ? grip * 0.3 : grip) * dt);

    this.steer = damp(this.steer, ctrl.steer, s.steer, dt);
    const radius = s.radius * (1 - up.handling * 0.07) * (1 + (Math.abs(along) / 22) ** 2);
    let yaw = (this.steer * along) / radius;
    const latMax = s.lat * (1 + up.handling * 0.12) * (1 - env.wet * 0.25) * (sliding ? 1.5 : 1);
    const lim = latMax / Math.max(Math.abs(along), 1);
    yaw = clamp(yaw, -lim, lim);
    this.h -= yaw * dt;               // positive steer turns right

    const [nx, nz] = this.forward;
    this.vx = nx * along + nz * side;
    this.vz = nz * along - nx * side;
    const prevAlong = this.speed;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.impact = 0;
    this.collide(env.colliders);
    this.speed = this.vx * nx + this.vz * nz;

    // body language
    const lateral = yaw * this.speed;
    const lean = s.lean > 0.2 ? clamp(lateral / 11, -1, 1) * s.lean : -clamp(lateral / 8, -1, 1) * s.lean;
    this.roll = damp(this.roll, lean, 8, dt);
    this.pitch = damp(this.pitch, clamp((prevAlong - this.speed) / Math.max(dt, 0.001) * 0.0016, -0.04, 0.04), 6, dt);
    this.y = depth > 0 ? -Math.min(depth * 0.12, 0.1) : 0;
    this.sync(dt);
  }

  collide(colliders) {
    const [fx, fz] = this.forward;
    for (const off of this.offsets) {
      const p = { x: this.x + fx * off, z: this.z + fz * off };
      const ox = p.x, oz = p.z;
      const n = colliders.resolve(p, this.radius);
      if (!n) continue;
      this.x += p.x - ox; this.z += p.z - oz;
      this.bounce(n.x, n.z);
      // glance off walls instead of sticking to them
      this.h += clamp((fx * n.z - fz * n.x) * off * 0.012 * Math.min(Math.abs(this.speed), 8), -0.05, 0.05);
    }
    this.x = clamp(this.x, BOUNDS.minX, BOUNDS.maxX);
    this.z = clamp(this.z, BOUNDS.minZ, BOUNDS.maxZ);
  }

  bounce(nx, nz) {
    const vn = this.vx * nx + this.vz * nz;
    if (vn >= 0) return;
    this.impact = Math.max(this.impact || 0, -vn);
    this.vx -= nx * vn * 1.2;
    this.vz -= nz * vn * 1.2;
    const k = 1 - Math.min(0.35, -vn * 0.04);
    this.vx *= k; this.vz *= k;
  }

  sync(dt) {
    this.holder.position.set(this.x, this.y, this.z);
    this.holder.rotation.y = this.h;
    this.model.group.rotation.z = this.roll;
    this.model.group.rotation.x = this.pitch;
    for (const w of this.model.wheels) {
      w.spin.rotation.x += (this.speed * dt) / w.r;
      if (w.front) w.pivot.rotation.y = -this.steer * 0.5;
    }
  }

  // Where to stand after getting out: the clearer side.
  exitPoint(colliders) {
    const [fx, fz] = this.forward;
    const d = this.model.width / 2 + 0.65;
    const tries = [[fz * d, -fx * d], [-fz * d, fx * d], [-fx * (this.model.length / 2 + 0.8), -fz * (this.model.length / 2 + 0.8)]];
    for (const [dx, dz] of tries) if (!colliders.blocked(this.x + dx, this.z + dz, 0.35)) return { x: this.x + dx, z: this.z + dz };
    return { x: this.x + tries[0][0], z: this.z + tries[0][1] };
  }

  // Simple chauffeur used by race rivals: follow a list of [x,z] points.
  chase(target, limit) {
    const want = Math.atan2(target[0] - this.x, target[1] - this.z);
    const diff = angleDiff(this.h, want);
    return { steer: clamp(-diff * 2.2, -1, 1), gas: this.speed < limit && !(Math.abs(diff) > 0.9 && this.speed > 7), brake: this.speed > limit + 2 || (Math.abs(diff) > 0.9 && this.speed > 9) };
  }
}
