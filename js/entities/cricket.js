import * as THREE from 'three';
import { ZONES } from '../world/map.js';
import { lerp } from '../core/util.js';

// A never-ending street match: run up, bowl, swing, chase.
export class Cricket {
  constructor(scene, crowd, audio) {
    this.audio = audio;
    const [cx, cz] = ZONES.cricket.rect;
    this.cx = cx; this.cz = cz;
    const kid = (x, z, anim, h) => crowd.add({ x, z, anim, h, scale: 0.8 });
    this.batter = kid(cx + 0.35, cz + 8.6, 'bat', Math.PI);
    this.bowler = kid(cx, cz - 13, 'idle', 0);
    this.keeper = kid(cx, cz + 11, 'field', Math.PI);
    this.fielders = [kid(cx - 14, cz + 2, 'field', Math.PI / 2), kid(cx + 14, cz - 6, 'field', -Math.PI / 2), kid(cx + 9, cz + 18, 'field', Math.PI)];
    this.homes = this.fielders.map((f) => [f.x, f.z]);

    this.bat = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.62, 0.04), new THREE.MeshStandardMaterial({ color: 0xc89a5a, roughness: 0.7 }));
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: 0xb8ff2a, roughness: 0.5 }));
    this.bat.castShadow = this.ball.castShadow = true;
    scene.add(this.bat, this.ball);
    this.t = 0;
    this.stage = 'runup';
    this.vel = new THREE.Vector3();
  }

  update(dt) {
    const { cx, cz, bowler, batter, ball } = this;
    this.t += dt;
    if (this.stage === 'runup') {
      bowler.anim = 'bowl';
      const k = Math.min(1, this.t / 1.8);
      bowler.z = lerp(cz - 14, cz - 8.5, k);
      bowler.swing = Math.max(0, (k - 0.7) / 0.3);
      ball.position.set(bowler.x - 0.3, 1.2 + bowler.swing * 0.6, bowler.z);
      batter.swing = 0;
      if (k >= 1) this.go('delivery');
    } else if (this.stage === 'delivery') {
      bowler.anim = 'idle';
      const k = this.t / 0.85;
      ball.position.set(cx - 0.1, k < 0.65 ? lerp(1.7, 0.08, k / 0.65) : lerp(0.08, 0.7, (k - 0.65) / 0.35), lerp(cz - 8.3, cz + 8.3, k));
      if (k > 0.72) batter.swing = Math.min(1, (k - 0.72) / 0.28);
      if (k >= 1) {
        this.audio.batNear?.(cx, cz);
        const a = Math.random() * Math.PI * 2, p = 6 + Math.random() * 7;
        this.vel.set(Math.sin(a) * p, 3 + Math.random() * 6, Math.cos(a) * p);
        this.go('hit');
      }
    } else if (this.stage === 'hit') {
      batter.swing = Math.max(0, 1 - this.t);
      this.vel.y -= 12 * dt;
      ball.position.addScaledVector(this.vel, dt);
      if (ball.position.y < 0.06) { ball.position.y = 0.06; this.vel.y *= -0.45; this.vel.multiplyScalar(0.93); }
      ball.position.x = Math.max(cx - 26, Math.min(cx + 26, ball.position.x));
      ball.position.z = Math.max(cz - 29, Math.min(cz + 29, ball.position.z));
      let best = null, bd = Infinity;
      for (const f of this.fielders) {
        const d = Math.hypot(f.x - ball.position.x, f.z - ball.position.z);
        if (d < bd) { bd = d; best = f; }
      }
      this.run(best, ball.position.x, ball.position.z, 4.5, dt);
      if ((bd < 0.8 && this.t > 0.7) || this.t > 6) this.go('return');
    } else {
      const k = Math.min(1, this.t / 1.6);
      if (this.t < dt * 2) this.from = ball.position.clone();
      if (this.from) ball.position.set(lerp(this.from.x, cx, k), 1 + Math.sin(k * Math.PI) * 3, lerp(this.from.z, cz - 13, k));
      this.fielders.forEach((f, i) => this.run(f, ...this.homes[i], 2.5, dt));
      bowler.anim = 'walk';
      bowler.z = lerp(bowler.z, cz - 14, dt * 2);
      if (this.t > 3) this.go('runup');
    }
    const s = batter.swing || 0;
    this.bat.position.set(batter.x - 0.15, 0.55 + s * 0.75, batter.z - 0.3 - Math.sin(s * Math.PI) * 0.35);
    this.bat.rotation.set(-0.4 - s * 2, 0, s * 0.7);
  }

  run(f, x, z, speed, dt) {
    const dx = x - f.x, dz = z - f.z, d = Math.hypot(dx, dz);
    if (d < 0.4) { f.anim = 'field'; return; }
    f.anim = 'walk'; f.pace = speed / 1.8;
    f.x += (dx / d) * speed * dt;
    f.z += (dz / d) * speed * dt;
    f.h = Math.atan2(dx, dz);
  }

  go(stage) { this.stage = stage; this.t = 0; }
}
