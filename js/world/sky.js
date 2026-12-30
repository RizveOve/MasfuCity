import * as THREE from 'three';
import { U } from './materials.js';
import { clamp, lerp, smooth } from '../core/util.js';

const C = (h) => new THREE.Color(h);
// sun elevation (-1..1) -> zenith, horizon, sun colour
const KEYS = [
  { e: -1.0, top: C(0x050814), hor: C(0x1a1a2a), sun: C(0x8fa8d8) },
  { e: -0.18, top: C(0x0a1028), hor: C(0x2b2536), sun: C(0x8fa8d8) },
  { e: 0.0, top: C(0x34406e), hor: C(0xd9795a), sun: C(0xff7b3a) },
  { e: 0.18, top: C(0x5f86b8), hor: C(0xe0b48a), sun: C(0xffb066) },
  { e: 0.55, top: C(0x6f9ac8), hor: C(0xcdc3ae), sun: C(0xfff0d6) },
  { e: 1.0, top: C(0x5d8fc9), hor: C(0xc9c4b2), sun: C(0xfff6e6) },
];

const skyMaterial = (uniforms) => new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, uniforms,
  vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
  fragmentShader: `
    uniform vec3 top, horizon, sunColor, sunDir; uniform float time, cloud, night, flash;
    varying vec3 vD;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
      return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+1.0),f.x), f.y); }
    float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<4;i++){ s+=a*n(p); p*=2.07; a*=0.5; } return s; }
    void main(){
      vec3 d = normalize(vD);
      float y = max(d.y, 0.0);
      vec3 col = mix(horizon, top, pow(y, 0.55));
      float sd = max(dot(d, sunDir), 0.0);
      col += sunColor * (pow(sd, 6.0)*0.18 + pow(sd, 60.0)*0.35) * (1.0-cloud*0.85);
      col += sunColor * smoothstep(0.9993, 0.9996, sd) * mix(14.0, 2.5, night) * (1.0-cloud);
      if (night > 0.3 && d.y > 0.0) {
        vec2 g = d.xz/(d.y+0.35)*90.0;
        col += vec3(step(0.995, h(floor(g)))) * night * (1.0-cloud) * smoothstep(0.05,0.4,d.y) * 0.6;
      }
      vec2 uv = d.xz/(y+0.22)*1.3 + vec2(time*0.006, time*0.002);
      float c = smoothstep(mix(0.55,0.2,cloud), mix(0.85,0.7,cloud), fbm(uv*1.6));
      vec3 cc = mix(horizon*1.15 + sunColor*0.12*(1.0-night), vec3(dot(horizon,vec3(0.33)))*0.6, cloud);
      cc *= 0.8 + 0.4*fbm(uv*3.7);
      col = mix(col, cc, c * mix(0.6,0.95,cloud) * smoothstep(-0.02,0.12,d.y));
      col = mix(col, horizon, smoothstep(0.14, -0.02, d.y));       // dust band
      if (d.y < 0.0) col = mix(horizon, horizon*0.35, clamp(-d.y*4.0,0.0,1.0));
      col += flash * vec3(0.7,0.75,0.95);
      gl_FragColor = vec4(col, 1.0);
    }`,
});

export class Sky {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.uniforms = {
      top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunColor: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, time: U.time, cloud: { value: 0 }, night: U.night, flash: { value: 0 },
    };
    const geo = new THREE.SphereGeometry(900, 24, 16);
    this.dome = new THREE.Mesh(geo, skyMaterial(this.uniforms));
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1;
    scene.add(this.dome);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.radius = 3;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfd4ff, 0x8a7458, 0.6);
    scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0xcdc3ae, 0.004);

    this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), skyMaterial(this.uniforms)));
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envTimer = 0;
    this.envTarget = null;
    this.sunDir = new THREE.Vector3();
  }

  setShadow(size) {
    this.sun.castShadow = size > 0;
    if (!size || this.sun.shadow.mapSize.x === size) return;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }

  update(dt, hour, focus, cloud, flash) {
    const ang = ((hour - 6) / 12) * Math.PI;
    const e = Math.sin(ang);
    this.sunDir.set(Math.cos(ang) * 0.85, e * 0.92, 0.38).normalize();
    const night = 1 - smooth(-0.12, 0.22, e);
    U.night.value = clamp(night + cloud * 0.35 * (1 - night), 0, 1);

    let i = 0;
    while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = clamp((e - a.e) / (b.e - a.e), 0, 1);
    const u = this.uniforms;
    u.top.value.lerpColors(a.top, b.top, t);
    u.horizon.value.lerpColors(a.hor, b.hor, t);
    u.sunColor.value.lerpColors(a.sun, b.sun, t);
    const dayness = smooth(-0.1, 0.3, e);
    const grey = C(0x7e858c).multiplyScalar(0.15 + dayness * 0.85);
    u.top.value.lerp(grey, cloud * 0.8);
    u.horizon.value.lerp(grey, cloud * 0.6);
    u.cloud.value = cloud;
    u.flash.value = flash;

    const moon = e < -0.04;
    const dir = moon ? V.set(-this.sunDir.x, Math.max(0.35, -this.sunDir.y), this.sunDir.z).normalize() : V.copy(this.sunDir);
    u.sunDir.value.copy(moon ? dir : this.sunDir);
    this.sun.color.copy(u.sunColor.value);
    this.sun.intensity = (moon ? 0.9 : 3.6 * smooth(-0.04, 0.2, e)) * (1 - cloud * 0.8) + flash * 3;
    this.hemi.color.copy(u.top.value).lerp(C(0xffffff), 0.35).lerp(C(0x8496c8), 1 - dayness);
    this.hemi.intensity = lerp(1.0, 0.95, dayness) + cloud * 0.25 * dayness + flash;
    this.scene.environmentIntensity = lerp(0.55, 0.75, dayness);
    this.scene.fog.color.copy(u.horizon.value).multiplyScalar(0.96);
    this.scene.fog.density = lerp(0.0036, 0.0075, cloud);
    this.exposure = lerp(1.55, 0.98, dayness) + cloud * 0.12;

    // shadow box follows the player, snapped to texels so edges do not crawl
    const texel = 90 / (this.sun.shadow.mapSize.x || 1024);
    const fx = Math.round(focus.x / texel) * texel, fz = Math.round(focus.z / texel) * texel;
    this.sun.target.position.set(fx, 0, fz);
    this.sun.position.set(fx + dir.x * 120, Math.max(0.2, dir.y) * 120, fz + dir.z * 120);
    const cam = this.sun.shadow.camera;
    if (cam.right !== 45) {
      cam.left = -45; cam.right = 45; cam.top = 45; cam.bottom = -45; cam.near = 1; cam.far = 260;
      cam.updateProjectionMatrix();
    }
    this.dome.position.set(focus.x, 0, focus.z);

    this.envTimer -= dt;
    if (this.envTimer <= 0) { this.envTimer = 6; this.refreshEnv(); }
  }

  refreshEnv() {
    const next = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 100);
    this.scene.environment = next.texture;
    this.envTarget?.dispose();
    this.envTarget = next;
  }
}

const V = new THREE.Vector3();
