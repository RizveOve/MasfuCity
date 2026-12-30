import * as THREE from 'three';
import { U } from './materials.js';
import { clamp, damp } from '../core/util.js';

const MAX = 6000;

export class Weather {
  constructor(scene, audio) {
    this.audio = audio;
    this.mode = 'auto';
    this.force = null;          // missions can demand rain
    this.intensity = 0;
    this.timer = 200;
    this.auto = 0;
    this.flash = 0;
    this.nextFlash = 12;

    const base = new THREE.PlaneGeometry(0.014, 0.75);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.attributes.position);
    g.setAttribute('uv', base.attributes.uv);
    const seed = new Float32Array(MAX * 3);
    for (let i = 0; i < MAX * 3; i++) seed[i] = Math.random();
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 3));
    g.instanceCount = 0;
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { time: U.time, amount: U.rain, night: U.night },
      vertexShader: `
        attribute vec3 seed; uniform float time; varying float vA;
        void main(){
          vec3 box = vec3(34.0, 18.0, 34.0);
          vec3 p = seed * box;
          p.y -= time * (17.0 + seed.x*6.0);
          p.x += time * 1.4;
          p = mod(p - cameraPosition, box) - box*0.5 + cameraPosition;
          vec3 toCam = normalize(vec3(cameraPosition.x - p.x, 0.0, cameraPosition.z - p.z) + 1e-4);
          vec3 side = vec3(toCam.z, 0.0, -toCam.x);
          p += side * position.x + vec3(0.06*position.y, position.y, 0.0);
          vA = smoothstep(17.0, 5.0, length(p - cameraPosition)) * (uv.y*0.7+0.3);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `uniform float amount, night; varying float vA;
        void main(){ gl_FragColor = vec4(mix(vec3(0.75,0.8,0.88), vec3(0.55,0.62,0.8), night), vA*0.45*amount); }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
  }

  get raining() { return this.force === 'rain' || (this.force !== 'clear' && (this.mode === 'monsoon' || (this.mode === 'auto' && this.auto === 1))); }

  update(dt, tier) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.auto = 1 - this.auto;
      this.timer = this.auto ? 100 + Math.random() * 70 : 220 + Math.random() * 160;
    }
    const want = this.raining ? 1 : 0;
    this.intensity = damp(this.intensity, want, 0.35, dt);
    U.rain.value = this.intensity > 0.02 ? this.intensity : 0;
    // roads soak quickly and dry slowly
    U.wet.value = clamp(U.wet.value + (want ? dt / 14 : -dt / 90), 0, 1);
    U.wind.value = 0.35 + this.intensity * 0.9;
    this.geo.instanceCount = Math.floor(Math.min(MAX, tier.rain) * this.intensity);
    this.mesh.visible = this.geo.instanceCount > 0;

    this.flash = Math.max(0, this.flash - dt * 4);
    if (this.intensity > 0.6) {
      this.nextFlash -= dt;
      if (this.nextFlash <= 0) {
        this.nextFlash = 14 + Math.random() * 30;
        this.flash = 1;
        setTimeout(() => this.audio.thunder(), 700 + Math.random() * 1800);
      }
    }
  }

  soak() { this.intensity = 1; U.wet.value = 1; }
}
