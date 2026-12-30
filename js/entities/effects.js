import * as THREE from 'three';
import { radialTexture } from '../world/textures.js';

const N = 220;

// Steam and water spray from one small pool of soft points.
export class Particles {
  constructor(scene) {
    this.pos = new Float32Array(N * 3);
    this.data = new Float32Array(N * 2);      // size, alpha
    this.vel = new Float32Array(N * 3);
    this.life = new Float32Array(N);
    this.max = new Float32Array(N);
    this.kind = new Uint8Array(N);
    this.i = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('data', new THREE.BufferAttribute(this.data, 2));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { map: { value: radialTexture() } },
      vertexShader: `attribute vec2 data; varying float vA; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vA = data.y; gl_PointSize = min(data.x * 600.0 / -mv.z, 90.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying float vA; void main(){ gl_FragColor = vec4(vec3(0.75,0.74,0.7), texture2D(map, gl_PointCoord).a * vA); }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(kind, x, y, z, vx, vy, vz, life) {
    const i = (this.i = (this.i + 1) % N);
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.life[i] = this.max[i] = life;
    this.kind[i] = kind;
  }

  steam(p, strength) {
    if (Math.random() > strength * 0.5) return;
    const r = () => Math.random() - 0.5;
    this.emit(0, p.x + r() * 0.25, p.y + 0.15, p.z + r() * 0.25, r() * 0.2, 0.6, r() * 0.2, 1.6);
  }

  splash(v, depth) {
    const fx = Math.sin(v.h), fz = Math.cos(v.h), w = v.model.width / 2;
    for (const s of [-1, 1]) {
      const r = () => Math.random() - 0.5;
      this.emit(1, v.x - fx * 0.6 + fz * s * w, 0.12 + depth, v.z - fz * 0.6 - fx * s * w,
        fz * s * 1.8 + r() - fx, 1.5 + depth * 5, -fx * s * 1.8 + r() - fz, 0.55);
    }
  }

  update(dt) {
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) { this.data[i * 2 + 1] = 0; continue; }
      this.life[i] -= dt;
      const k = i * 3, water = this.kind[i] === 1;
      if (water) this.vel[k + 1] -= 9 * dt;
      for (let a = 0; a < 3; a++) this.pos[k + a] += this.vel[k + a] * dt;
      const t = 1 - Math.max(0, this.life[i]) / this.max[i];
      this.data[i * 2] = water ? 0.14 + t * 0.3 : 0.16 + t * 0.6;
      this.data[i * 2 + 1] = (water ? 0.6 : 0.3) * (1 - t);
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.data.needsUpdate = true;
  }
}

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();

// Night driving: a real spotlight for the player, cheap glows and ground pools for everyone else.
export class Lights {
  constructor(scene) {
    this.spot = new THREE.SpotLight(0xfff1d0, 0, 45, 0.55, 0.55, 1.2);
    scene.add(this.spot, this.spot.target);
    const soft = radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
    const plane = new THREE.PlaneGeometry(1, 1);
    plane.rotateX(-Math.PI / 2);
    this.poolMat = new THREE.MeshBasicMaterial({ map: soft, color: 0xffe2b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 });
    this.pools = new THREE.InstancedMesh(plane, this.poolMat, 44);
    this.pools.frustumCulled = false;
    scene.add(this.pools);

    const points = (color, size) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(96 * 3), 3));
      const p = new THREE.Points(g, new THREE.PointsMaterial({ map: soft, color, size, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      p.frustumCulled = false;
      scene.add(p);
      return p;
    };
    this.heads = points(0xffedc0, 1.25);
    this.tails = points(0xff2a10, 0.6);
  }

  update(current, traffic, night, wet, walker) {
    const on = night > 0.45 ? Math.min(1, (night - 0.45) * 3) : 0;
    this.poolMat.opacity = on * (0.2 + wet * 0.12);
    this.heads.material.opacity = on * 0.85;
    this.tails.material.opacity = on * 0.8;
    this.heads.visible = this.tails.visible = this.pools.visible = on > 0;
    const head = this.heads.geometry.attributes.position, tail = this.tails.geometry.attributes.position;
    let h = 0, t = 0, n = 0;
    const lamp = (x, z, dir, len, width, y, twin) => {
      const fx = Math.sin(dir), fz = Math.cos(dir);
      for (const s of twin ? [-1, 1] : [0]) {
        if (h < 96) head.setXYZ(h++, x + fx * len * 0.52 + fz * s * width, y, z + fz * len * 0.52 - fx * s * width);
        if (t < 96) tail.setXYZ(t++, x - fx * len * 0.52 + fz * s * width, y, z - fz * len * 0.52 - fx * s * width);
      }
    };
    const pool = (x, z, dir, len) => {
      if (n >= 44) return;
      const d = len / 2 + 4;
      M4.compose(V.set(x + Math.sin(dir) * d, 0.18, z + Math.cos(dir) * d), Q.setFromEuler(E.set(0, dir, 0)), S.set(4.2, 1, 8.5));
      this.pools.setMatrixAt(n++, M4);
    };
    if (on > 0) {
      for (const a of traffic.agents.slice(0, traffic.count)) {
        if (a.type === 'rickshaw') continue;
        const twin = a.type === 'saloon' || a.type === 'bus';
        lamp(a.x, a.z, a.h, a.k.len, a.type === 'bus' ? 0.85 : 0.58, a.type === 'bus' ? 0.95 : 0.78, twin);
        pool(a.x, a.z, a.h, a.k.len);
      }
    }
    if (current && current.type !== 'rickshaw') {
      const m = current.model, twin = !['bike', 'cng'].includes(current.type);
      const fx = Math.sin(current.h), fz = Math.cos(current.h);
      this.spot.position.set(current.x + fx * m.length * 0.45, 1.1, current.z + fz * m.length * 0.45);
      this.spot.target.position.set(current.x + fx * 16, 0, current.z + fz * 16);
      this.spot.intensity = on * 90;
      if (on > 0) lamp(current.x, current.z, current.h, m.length, m.width * 0.34, 0.75, twin);
    } else if (current) {
      // a rickshaw carries only a little hanging lantern
      this.spot.position.set(current.x, 1.6, current.z);
      this.spot.target.position.set(current.x + Math.sin(current.h) * 8, 0, current.z + Math.cos(current.h) * 8);
      this.spot.intensity = on * 30;
    } else {
      // on foot Masfu carries a torch, which matters during load-shedding
      const fx = Math.sin(walker.h), fz = Math.cos(walker.h);
      this.spot.position.set(walker.x - fx * 0.8, 2.6, walker.z - fz * 0.8);
      this.spot.target.position.set(walker.x + fx * 5, 0, walker.z + fz * 5);
      this.spot.intensity = on * 28;
    }
    this.heads.geometry.setDrawRange(0, h);
    this.tails.geometry.setDrawRange(0, t);
    head.needsUpdate = tail.needsUpdate = true;
    this.pools.count = n;
    this.pools.instanceMatrix.needsUpdate = true;
  }
}
