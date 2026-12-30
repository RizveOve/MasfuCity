import * as THREE from 'three';
import * as T from './textures.js';

// Uniforms shared by every material that reacts to weather, time or power cuts.
export const U = {
  time: { value: 0 },
  wet: { value: 0 },
  rain: { value: 0 },
  night: { value: 0 },
  power: { value: 1 },
  wind: { value: 0.4 },
};

const NOISE = `
float mcHash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float mcNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mcHash(i),mcHash(i+vec2(1,0)),f.x), mix(mcHash(i+vec2(0,1)),mcHash(i+1.0),f.x), f.y); }
`;

// Wet ground: darker, glossier, with puddles that mirror the sky and ripple in rain.
export function wettable(mat, puddleBias = 0) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uWet: U.wet, uRain: U.rain, uTime: U.time });
    sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\n vWp = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = `uniform float uWet, uRain, uTime; varying vec3 vWp;\n${NOISE}` + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        float big = mcNoise(vWp.xz*0.035)*0.55 + mcNoise(vWp.xz*0.17)*0.3 + mcNoise(vWp.xz*0.9)*0.15;
        diffuseColor.rgb *= 0.86 + 0.28*mcNoise(vWp.xz*0.05 + 7.0);
        float puddle = smoothstep(${(0.6 - puddleBias).toFixed(3)}, ${(0.68 - puddleBias).toFixed(3)}, big) * smoothstep(0.15, 0.8, uWet);
        diffuseColor.rgb *= mix(1.0, 0.55, uWet) * mix(1.0, 0.6, puddle);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, roughnessFactor*0.38, uWet);
        roughnessFactor = mix(roughnessFactor, 0.035, puddle);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 flatN = normalize((viewMatrix * vec4(0.0,1.0,0.0,0.0)).xyz);
          vec3 rip = vec3(0.0);
          if (uRain > 0.01) {
            vec2 g = vWp.xz*2.2; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
            float ph = fract(uTime*1.3 + mcHash(id));
            float d = length(f - (vec2(mcHash(id+3.1), mcHash(id+9.7))-0.5)*0.4);
            float ring = sin((d - ph*0.5)*40.0) * smoothstep(0.08, 0.0, abs(d - ph*0.5)) * (1.0-ph);
            rip = (viewMatrix * vec4(normalize(f+1e-4).x*ring, 0.0, normalize(f+1e-4).y*ring, 0.0)).xyz * uRain * 0.45;
          }
          normal = normalize(mix(normal, flatN, max(puddle, uWet*0.35)) + rip*puddle);
        }`);
  };
  mat.customProgramCacheKey = () => `wet${puddleBias}`;
  return mat;
}

// Cloth and leaves swaying. Weight comes from how far the vertex hangs below its pin.
export function swaying(mat, amp) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: U.time, uWind: U.wind });
    sh.vertexShader = 'uniform float uTime, uWind;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       #ifdef USE_INSTANCING
         vec3 ip = instanceMatrix[3].xyz;
       #else
         vec3 ip = vec3(0.0);
       #endif
       float sw = sin(uTime*2.1 + ip.x*0.7 + ip.z*0.9 + position.x*2.0) * uWind * ${amp.toFixed(3)};
       transformed.z += sw * (1.0 - uv.y);
       transformed.x += sw * 0.25 * (1.0 - uv.y);`);
  };
  mat.customProgramCacheKey = () => `sway${amp}`;
  return mat;
}

export function makeMaterials() {
  const M = {};
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });

  const styles = ['grill', 'balcony', 'ribbon', 'brick'];
  M.facades = styles.map((s, i) => {
    const f = T.facade(s, 100 + i * 17);
    return (M[`f${i}`] = std({ ...f, roughness: 1, metalness: 0.0, emissive: 0xffffff, emissiveIntensity: 0, envMapIntensity: 0.9 }));
  });
  M.side = T.pbr('plaster', { roughness: 1 });
  M.stain = T.pbr('stain', { roughness: 1 });
  M.brick = T.pbr('brick', { roughness: 1 });
  M.white = T.pbr('white', { roughness: 0.9 });
  M.roof = T.pbr('concrete', { roughness: 1 });
  M.wood = T.pbr('wood', { roughness: 1 });
  M.rust = T.pbr('rust', { roughness: 0.9, metalness: 0.35 });
  M.tin = T.pbr('corrugated', { roughness: 0.55, metalness: 0.55, side: THREE.DoubleSide });
  M.road = wettable(T.pbr('asphalt', { roughness: 0.95, color: 0xcfcac2 }), 0);
  M.paving = wettable(T.pbr('paving', { roughness: 1, color: 0xcfc8bc }), -0.01);
  M.dirt = wettable(T.pbr('dirt', { roughness: 1, color: 0xd2c8ba, normalScale: new THREE.Vector2(0.45, 0.45) }), 0.02);
  M.grass = wettable(T.pbr('grass', { roughness: 1, color: 0xb8c49a }), -0.06);
  M.paint = wettable(std({ roughness: 0.8, side: THREE.DoubleSide }), 0);
  M.road.userData.noCast = M.paving.userData.noCast = M.dirt.userData.noCast = M.grass.userData.noCast = M.paint.userData.noCast = true;

  M.plain = std({ roughness: 0.85 });
  M.metal = std({ roughness: 0.45, metalness: 0.75 });
  M.wire = std({ color: 0x0c0c0c, roughness: 0.6 });
  M.wire.userData.noCast = true;
  M.grille = std({ map: T.grilleTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 });
  M.sign = std({ map: T.signAtlas(), roughness: 0.65, emissive: 0xffffff, emissiveIntensity: 0 });
  M.sign.emissiveMap = M.sign.map;
  M.shop = std({ map: T.shopAtlas(), roughness: 0.9, emissive: 0xffffff, emissiveIntensity: 0 });
  M.shop.emissiveMap = M.shop.map;
  M.tube = std({ color: 0xffffff, emissive: 0xeafff0, emissiveIntensity: 0.2 });
  M.lamp = std({ color: 0xfff1d0, emissive: 0xffc877, emissiveIntensity: 0.1 });
  M.fairy = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true });
  M.glass = std({ color: 0x0e1a20, roughness: 0.06, metalness: 0.7, envMapIntensity: 1.3 });
  M.ao = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, map: aoStrip(), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  M.ao.userData.noCast = true;

  // wet ground needs sky reflections to read well
  for (const k of ['road', 'paving', 'dirt']) M[k].envMapIntensity = 1.15;
  return M;
}

function aoStrip() {
  const c = T.canvas(8, 64), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');   // canvas top = v 1 = against the wall
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 8, 64);
  const t = T.tex(c, { repeat: false });
  return t;
}

export function updateMaterials(M) {
  const lit = U.night.value * U.power.value;
  for (const f of M.facades) f.emissiveIntensity = lit * 1.1;
  M.shop.emissiveIntensity = (0.06 + lit * 0.95) * U.power.value;
  M.sign.emissiveIntensity = lit * 0.6;
  M.tube.emissiveIntensity = (0.25 + lit * 3.2) * U.power.value;
  M.lamp.emissiveIntensity = 0.05 + lit * 5;
}
