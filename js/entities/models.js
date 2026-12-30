import * as THREE from 'three';
import { mergeGeometries } from '../../vendor/three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from '../../vendor/three/addons/geometries/RoundedBoxGeometry.js';
import { artTexture, canvas, tex, grilleTexture, FONT } from '../world/textures.js';

// All vehicles are modelled in code. +Z is forward, +X is the vehicle's left.
let MATS;
export function vehicleMats() {
  if (MATS) return MATS;
  const m = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  MATS = {
    paint: m({ roughness: 0.26, metalness: 0.35, envMapIntensity: 1.25 }),
    matte: m({ roughness: 0.82 }),
    glass: m({ roughness: 0.04, metalness: 0.85, envMapIntensity: 1.6 }),
    chrome: m({ roughness: 0.16, metalness: 1, envMapIntensity: 1.3 }),
    cage: m({ map: grilleTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.5 }),
    head: m({ emissive: 0xfff0c8, emissiveIntensity: 0.15, roughness: 0.15 }),
    tail: m({ emissive: 0xff1808, emissiveIntensity: 0.2, roughness: 0.3 }),
  };
  return MATS;
}

const col = new THREE.Color();
function tinted(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  col.set(color);
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  g.clearGroups();
  return g;
}

export function part(parent, geo, mat, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(tinted(geo, color), typeof mat === 'string' ? vehicleMats()[mat] : mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export const box = (w, h, d, r = 0.03) => (r > 0 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d));
export const cyl = (r, h, s = 12, r2 = r) => new THREE.CylinderGeometry(r, r2, h, s);
export const ball = (r, s = 12) => new THREE.SphereGeometry(r, s, Math.max(6, s * 0.7 | 0));

// A tube between two points.
export function rod(parent, a, b, r, mat, color) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const m = part(parent, cyl(r, d.length(), 7), mat, color);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  return m;
}
const UP = new THREE.Vector3(0, 1, 0);

// Extrude a side view (z, y) across the vehicle's width with rounded edges.
function profile(shape, width, bevel = 0.07) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 14 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2);
  return g;
}

function poly(pts) {
  const s = new THREE.Shape();
  pts.forEach((p, i) => {
    if (i === 0) s.moveTo(p[0], p[1]);
    else if (p.length === 4) s.quadraticCurveTo(p[2], p[3], p[0], p[1]);
    else s.lineTo(p[0], p[1]);
  });
  return s;
}

// Lower body with wheel arches cut out.
function hull(rearZ, frontZ, archR, rearW, frontW, floor, top) {
  const s = new THREE.Shape();
  s.moveTo(rearZ, floor + 0.08);
  s.lineTo(rearZ + 0.12, floor);
  s.lineTo(rearW - archR, floor);
  s.absarc(rearW, floor, archR, Math.PI, 0, true);
  s.lineTo(frontW - archR, floor);
  s.absarc(frontW, floor, archR, Math.PI, 0, true);
  s.lineTo(frontZ - 0.15, floor);
  for (const p of top) p.length === 4 ? s.quadraticCurveTo(p[2], p[3], p[0], p[1]) : s.lineTo(p[0], p[1]);
  s.lineTo(rearZ, floor + 0.08);
  return s;
}

function wheel(root, x, y, z, r, width, { spokes = 0, rim = '#b9bcc0', front = false } = {}) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  const spin = new THREE.Group();
  pivot.add(spin);
  root.add(pivot);
  if (spokes) {
    part(spin, new THREE.TorusGeometry(r - width / 2, width / 2, 7, 24), 'matte', '#101010', 0, 0, 0, 0, Math.PI / 2);
    part(spin, new THREE.TorusGeometry(r - width * 1.1, 0.012, 5, 24), 'chrome', rim, 0, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < spokes; i++) part(spin, cyl(0.006, (r - width) * 2, 4), 'chrome', rim, 0, 0, 0, (i / spokes) * Math.PI);
    part(spin, cyl(0.04, width * 2.2, 8), 'chrome', rim, 0, 0, 0, 0, 0, Math.PI / 2);
  } else {
    part(spin, new THREE.TorusGeometry(r - width * 0.42, width * 0.42, 10, 24), 'matte', '#0d0d0d', 0, 0, 0, 0, Math.PI / 2).scale.z = 1.35;
    part(spin, cyl(r - width * 0.7, width * 0.8, 20), 'chrome', rim, 0, 0, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 5; i++) part(spin, box(width * 0.9, r * 1.1, r * 0.13, 0), 'matte', '#1c1c1e', 0, 0, 0, (i / 5) * Math.PI);
    part(spin, cyl(r * 0.17, width * 0.96, 10), 'chrome', rim, 0, 0, 0, 0, 0, Math.PI / 2);
  }
  return { pivot, spin, r, front };
}

function plate(root, text, z, y, ry) {
  const c = canvas(256, 80), g = c.getContext('2d');
  g.fillStyle = '#f4f4ee'; g.fillRect(0, 0, 256, 80);
  g.fillStyle = '#111'; g.font = `800 34px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 42, 240);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.14), new THREE.MeshStandardMaterial({ map: tex(c, { srgb: true, repeat: false }), roughness: 0.5 }));
  m.position.set(0, y, z); m.rotation.y = ry;
  root.add(m);
}

// Seated driver baked into traffic vehicles.
export function sitter(root, x, y, z, shirt, { lean = 0.1, legs = true } = {}) {
  part(root, new THREE.CapsuleGeometry(0.17, 0.3, 4, 10), 'matte', shirt, x, y + 0.32, z + lean * 0.3, lean);
  part(root, ball(0.115), 'matte', '#8d5a3c', x, y + 0.72, z + lean * 0.75);
  part(root, ball(0.122), 'matte', '#15100d', x, y + 0.755, z + lean * 0.75 - 0.02).scale.set(1, 0.8, 1);
  if (legs) for (const s of [-0.1, 0.1]) {
    rod(root, [x + s, y + 0.05, z], [x + s, y, z + 0.34], 0.075, 'matte', '#2c3440');
    rod(root, [x + s, y, z + 0.34], [x + s, y - 0.38, z + 0.44], 0.06, 'matte', '#2c3440');
  }
  for (const s of [-0.21, 0.21]) rod(root, [x + s, y + 0.5, z + lean * 0.4], [x + s * 0.9, y + 0.24, z + 0.4], 0.05, 'matte', shirt);
}

function saloonModel(color) {
  const g = new THREE.Group(), wheels = [];
  part(g, profile(hull(-2.15, 2.15, 0.4, -1.3, 1.34, 0.3, [[2.17, 0.66], [1.95, 0.86, 2.16, 0.84], [0.9, 0.96], [-1.2, 0.99], [-2.12, 0.92], [-2.18, 0.55]]), 1.72, 0.12), 'paint', color);
  part(g, profile(poly([[0.92, 0.94], [0.38, 1.42], [-0.85, 1.44], [-1.38, 0.96]]), 1.5, 0.05), 'glass', '#18242c');
  part(g, profile(poly([[0.46, 1.4], [0.3, 1.49], [-0.82, 1.5], [-0.98, 1.4]]), 1.54, 0.05), 'paint', color);
  for (const s of [-0.755, 0.755]) {
    rod(g, [s, 0.97, 0.9], [s, 1.43, 0.38], 0.035, 'paint', color);
    rod(g, [s, 0.98, -0.25], [s, 1.45, -0.25], 0.04, 'matte', '#111');
    rod(g, [s, 0.98, -1.32], [s, 1.43, -0.88], 0.07, 'paint', color);
    part(g, box(0.16, 0.1, 0.12), 'paint', color, s * 1.2, 1.02, 0.8);
    part(g, box(0.02, 0.05, 3.3, 0), 'chrome', '#ccc', s * 1.145, 0.66, 0);
    for (const z of [0.15, -0.75]) part(g, box(0.02, 0.035, 0.16, 0), 'chrome', '#ddd', s * 1.147, 0.82, z);
  }
  for (const [z, c] of [[2.16, '#c8ccd0'], [-2.17, '#c8ccd0']]) part(g, box(1.74, 0.14, 0.14, 0.05), 'chrome', c, 0, 0.45, z);
  part(g, box(0.62, 0.16, 0.05), 'matte', '#0c0c0c', 0, 0.66, 2.165);
  for (let i = -3; i <= 3; i++) part(g, box(0.012, 0.14, 0.02, 0), 'chrome', '#ddd', i * 0.085, 0.66, 2.195);
  for (const s of [-0.58, 0.58]) {
    part(g, box(0.34, 0.15, 0.06), 'head', '#f8f4e6', s, 0.68, 2.16);
    part(g, box(0.36, 0.15, 0.05), 'tail', '#8c0e10', s, 0.72, -2.175);
  }
  plate(g, 'ঢাকা মেট্রো-গ ২১', 2.24, 0.45, 0);
  plate(g, 'ঢাকা মেট্রো-গ ২১', -2.25, 0.62, Math.PI);
  for (const [z, front] of [[1.34, true], [-1.3, false]]) for (const s of [-0.77, 0.77]) wheels.push(wheel(g, s, 0.32, z, 0.34, 0.2, { front }));
  return { group: g, wheels, seat: [-0.35, 0.45, -0.1], pose: 'hidden', length: 4.4, width: 1.75, height: 1.5 };
}

function royceModel(color) {
  const g = new THREE.Group(), wheels = [];
  part(g, profile(hull(-2.75, 2.75, 0.52, -1.8, 1.85, 0.34, [[2.72, 1.04], [2.55, 1.16, 2.72, 1.16], [0.9, 1.22], [-1.9, 1.2], [-2.68, 1.05, -2.6, 1.2], [-2.78, 0.6]]), 2.02, 0.16), 'paint', color);
  part(g, profile(poly([[0.92, 1.18], [0.58, 1.74], [-1.42, 1.76], [-1.98, 1.18]]), 1.76, 0.07), 'glass', '#10181e');
  part(g, profile(poly([[0.7, 1.7], [0.42, 1.85], [-1.3, 1.87], [-1.66, 1.68]]), 1.82, 0.09), 'paint', '#c9ccd1');
  part(g, box(1.5, 0.05, 1.75, 0.02), 'paint', '#c9ccd1', 0, 1.23, 1.7);
  for (const s of [-0.89, 0.89]) {
    rod(g, [s, 1.2, 0.9], [s, 1.76, 0.56], 0.045, 'paint', color);
    rod(g, [s, 1.2, -0.3], [s, 1.8, -0.3], 0.055, 'paint', color);
    part(g, profile(poly([[-1.2, 1.2], [-1.2, 1.78], [-1.5, 1.76], [-1.98, 1.18]]), 0.1, 0.02), 'paint', color, s * 0.98);
    part(g, box(0.16, 0.13, 0.14, 0.05), 'chrome', '#d8dade', s * 1.22, 1.28, 0.86);
    part(g, box(0.02, 0.035, 4.6, 0), 'chrome', '#e8e8ec', s * 1.14, 1.04, -0.02);
    part(g, box(0.05, 0.1, 2.7, 0.02), 'chrome', '#d0d2d6', s * 1.13, 0.4, 0);
    for (const z of [-0.05, -0.55]) part(g, box(0.02, 0.04, 0.2, 0), 'chrome', '#eee', s * 1.145, 0.98, z);
  }
  part(g, box(0.82, 0.66, 0.14, 0.02), 'chrome', '#d6d8dc', 0, 0.9, 2.74);
  for (let i = -5; i <= 5; i++) part(g, box(0.022, 0.55, 0.03, 0), 'matte', '#16171a', i * 0.066, 0.88, 2.82);
  part(g, box(0.92, 0.07, 0.18, 0.02), 'chrome', '#e8e8ec', 0, 1.25, 2.72);
  for (let i = -2; i <= 2; i++) part(g, new THREE.ConeGeometry(0.02, 0.14, 6), 'chrome', '#f0d68a', i * 0.025, 1.35 - Math.abs(i) * 0.012, 2.7, 0, 0, -i * 0.35);
  for (const s of [-0.68, 0.68]) {
    part(g, box(0.34, 0.1, 0.06, 0.03), 'head', '#ffffff', s, 0.98, 2.74);
    part(g, cyl(0.08, 0.06, 14), 'head', '#fff6e0', s, 0.76, 2.74, Math.PI / 2);
    part(g, box(0.14, 0.38, 0.05, 0.02), 'tail', '#7c0a0c', s * 1.15, 0.92, -2.76);
  }
  for (const z of [2.72, -2.74]) part(g, box(2.02, 0.2, 0.2, 0.08), 'paint', color, 0, 0.5, z);
  plate(g, 'ঢাকা মেট্রো-ভ ০১', 2.84, 0.48, 0);
  plate(g, 'ঢাকা মেট্রো-ভ ০১', -2.86, 0.7, Math.PI);
  for (const [z, front] of [[1.85, true], [-1.8, false]]) for (const s of [-0.9, 0.9]) wheels.push(wheel(g, s, 0.43, z, 0.45, 0.28, { front, rim: '#e4e6ea' }));
  return { group: g, wheels, seat: [-0.45, 0.6, 0], pose: 'hidden', length: 5.7, width: 2.05, height: 1.9 };
}

function ferrariModel(color) {
  const g = new THREE.Group(), wheels = [];
  part(g, profile(hull(-2.2, 2.25, 0.42, -1.42, 1.38, 0.2, [[2.26, 0.4], [1.75, 0.66, 2.2, 0.55], [0.75, 0.86, 1.3, 0.8], [-0.9, 0.9], [-1.55, 1.0, -1.2, 1.0], [-2.16, 0.92], [-2.24, 0.45]]), 1.84, 0.2), 'paint', color);
  // haunches and front fenders
  for (const s of [-0.82, 0.82]) {
    part(g, ball(1, 20), 'paint', color, s, 0.68, -1.4).scale.set(0.17, 0.27, 0.66);
    part(g, ball(1, 20), 'paint', color, s * 0.98, 0.6, 1.38).scale.set(0.14, 0.17, 0.58);
  }
  part(g, profile(poly([[0.82, 0.84], [-0.08, 1.2, 0.34, 1.16], [-0.72, 1.19], [-1.75, 0.94, -1.2, 1.12]]), 1.34, 0.12), 'glass', '#0c1218');
  part(g, profile(poly([[-0.05, 1.17], [-0.2, 1.23], [-0.72, 1.22], [-0.95, 1.12]]), 1.2, 0.05), 'paint', color);
  for (const s of [-1, 1]) {
    part(g, box(0.06, 0.24, 0.62, 0.03), 'matte', '#08080a', s * 0.92, 0.55, -0.55, 0.25);
    part(g, box(0.18, 0.09, 0.13, 0.04), 'paint', color, s * 0.92, 0.98, 0.5);
    part(g, box(0.34, 0.07, 0.2, 0.03), 'head', '#eef6ff', s * 0.6, 0.6, 1.96, 0.42, s * 0.3);
    for (const k of [0.4, 0.68]) part(g, cyl(0.095, 0.06, 18), 'tail', '#a5080a', s * k, 0.74, -2.23, Math.PI / 2);
    for (const k of [0.2, 0.36]) part(g, cyl(0.065, 0.14, 12), 'chrome', '#bbb', s * k, 0.36, -2.2, Math.PI / 2);
    part(g, box(0.42, 0.14, 0.08, 0.04), 'matte', '#060607', s * 0.55, 0.34, 2.2);
  }
  part(g, box(0.6, 0.18, 0.08, 0.05), 'matte', '#060607', 0, 0.33, 2.23);
  part(g, box(1.9, 0.07, 0.5, 0.02), 'matte', '#101012', 0, 0.2, 2.05);
  part(g, box(1.5, 0.18, 0.2, 0.04), 'matte', '#0b0b0d', 0, 0.36, -2.14);
  part(g, box(1.55, 0.05, 0.2, 0.02), 'paint', color, 0, 1.0, -2.08, -0.15);
  plate(g, 'ঢাকা মেট্রো-ফ ০৯', -2.26, 0.56, Math.PI);
  for (const [z, front] of [[1.38, true], [-1.42, false]]) for (const s of [-0.86, 0.86]) wheels.push(wheel(g, s, 0.34, z, 0.36, front ? 0.25 : 0.32, { front, rim: '#c8cad0' }));
  return { group: g, wheels, seat: [-0.4, 0.3, -0.3], pose: 'hidden', length: 4.55, width: 2.0, height: 1.25 };
}

function cngModel() {
  const g = new THREE.Group(), wheels = [];
  const green = '#0f7a4a', black = '#16181a', yellow = '#e8c21a';
  // nose and dashboard
  part(g, profile(poly([[0.72, 0.36], [1.28, 0.42], [1.38, 0.72, 1.42, 0.46], [1.05, 1.08, 1.3, 1.06], [0.78, 1.08]]), 0.86, 0.12), 'paint', green);
  // passenger tub
  part(g, profile(poly([[-1.32, 0.45], [-1.14, 0.34], [-0.95, 0.34], [-0.95, 0.58, -1.0, 0.56], [-0.34, 0.34, -0.34, 0.72], [0.82, 0.32], [0.82, 0.46], [-0.1, 0.5], [-0.1, 0.62], [-1.0, 0.72], [-1.16, 1.08], [-1.34, 1.08]]), 1.34, 0.08), 'paint', green);
  part(g, box(1.36, 0.09, 1.5, 0.02), 'paint', yellow, 0, 0.55, -0.62).scale.set(1, 1, 0.96);
  part(g, box(1.28, 0.5, 0.16, 0.05), 'paint', green, 0, 1.25, -1.24);
  // canvas roof and frame
  part(g, profile(poly([[1.0, 1.66], [0.6, 1.84, 0.95, 1.84], [-1.0, 1.87], [-1.36, 1.5, -1.36, 1.86], [-1.3, 1.46], [-0.96, 1.76, -1.26, 1.76], [0.66, 1.73], [0.98, 1.6]]), 1.36, 0.05), 'matte', black);
  for (const s of [-0.63, 0.63]) {
    rod(g, [s * 0.68, 1.04, 1.04], [s * 0.82, 1.7, 0.92], 0.025, 'paint', black);
    rod(g, [s, 0.62, -0.12], [s, 1.76, -0.08], 0.025, 'paint', green);
    rod(g, [s, 1.0, -1.25], [s, 1.55, -1.3], 0.025, 'paint', green);
    // wire cage doors
    part(g, new THREE.PlaneGeometry(1.02, 1.02), 'cage', '#0f7a4a', s * 1.02, 1.17, -0.62, 0, Math.PI / 2);
    part(g, box(0.05, 0.05, 1.1, 0), 'paint', green, s * 1.02, 1.0, -0.62);
    part(g, box(0.16, 0.12, 0.05), 'matte', black, s * 1.05, 1.34, 1.05);
    part(g, box(0.12, 0.09, 0.05), 'tail', '#900c0c', s * 0.85, 0.78, -1.34);
    part(g, box(0.1, 0.2, 0.62, 0.08), 'paint', green, s * 1.04, 0.56, -0.95);
  }
  part(g, box(0.94, 0.52, 0.03, 0.01), 'glass', '#2a3c44', 0, 1.36, 0.99, -0.18);
  part(g, box(0.03, 0.55, 0.035, 0), 'matte', black, 0, 1.36, 1.01, -0.18);
  part(g, box(0.82, 0.14, 0.34, 0.05), 'matte', '#6b1c20', 0, 0.82, 0.22);
  part(g, box(1.18, 0.16, 0.5, 0.06), 'matte', '#6b1c20', 0, 0.8, -0.85);
  part(g, box(1.18, 0.55, 0.12, 0.05), 'matte', '#6b1c20', 0, 1.1, -1.12, -0.12);
  rod(g, [-0.3, 1.12, 0.72], [0.3, 1.12, 0.72], 0.022, 'matte', black);
  part(g, cyl(0.1, 0.1, 14), 'head', '#fff4d8', 0, 0.84, 1.37, Math.PI / 2 - 0.25);
  part(g, box(0.34, 0.04, 0.04, 0), 'chrome', '#ddd', 0, 0.62, 1.4);
  plate(g, 'ঢাকা মেট্রো-থ ১১', 1.43, 0.5, 0);
  plate(g, 'ঢাকা মেট্রো-থ ১১', -1.45, 0.72, Math.PI);
  wheels.push(wheel(g, 0, 0.27, 1.06, 0.27, 0.14, { front: true }));
  for (const s of [-0.62, 0.62]) wheels.push(wheel(g, s, 0.27, -0.92, 0.27, 0.15));
  return { group: g, wheels, seat: [0, 0.88, 0.22], pose: 'sit', length: 2.8, width: 1.38, height: 1.85 };
}

const artMats = new Map();
export function artMaterial(style) {
  if (!artMats.has(style)) artMats.set(style, new THREE.MeshStandardMaterial({ map: artTexture(style), roughness: 0.45, metalness: 0.15, side: THREE.DoubleSide, vertexColors: true }));
  return artMats.get(style);
}

function rickshawModel(_, art = 'lotus') {
  const g = new THREE.Group(), wheels = [];
  const frame = '#1c4d3a', chrome = '#c9ccd0';
  const artMat = artMaterial(art);
  const T = (a, b, r = 0.022, c = frame) => rod(g, a, b, r, 'paint', c);
  // front fork, head tube, handlebar
  for (const s of [-0.055, 0.055]) T([s, 0.36, 1.0], [s, 0.82, 0.82]);
  T([0, 0.82, 0.82], [0, 1.14, 0.7]);
  T([-0.3, 1.16, 0.66], [0.3, 1.16, 0.66], 0.018, chrome);
  for (const s of [-0.3, 0.3]) T([s, 1.16, 0.66], [s * 1.05, 1.12, 0.52], 0.024, '#181818');
  part(g, ball(0.05, 10), 'chrome', '#e8d28a', 0.14, 1.2, 0.69);       // bell
  T([0, 1.02, 0.76], [0, 0.42, 0.24]); T([0, 0.95, 0.77], [0, 0.82, 0.12]);
  T([0, 0.42, 0.24], [0, 0.88, 0.08]); T([0, 0.42, 0.24], [0, 0.42, -0.62], 0.028);
  T([-0.52, 0.36, -0.66], [0.52, 0.36, -0.66], 0.025);
  part(g, box(0.18, 0.07, 0.3, 0.035), 'matte', '#2a1a10', 0, 0.93, 0.09);
  part(g, cyl(0.11, 0.02, 16), 'chrome', chrome, 0.04, 0.42, 0.24, 0, 0, Math.PI / 2);
  // passenger bench
  for (const s of [-0.4, 0.4]) { T([s, 0.36, -0.66], [s, 0.82, -0.68]); T([s, 0.62, -0.2], [s, 0.82, -0.5]); T([0, 0.42, -0.3], [s, 0.62, -0.2]); }
  part(g, box(0.98, 0.13, 0.5, 0.05), 'matte', '#a8182a', 0, 0.89, -0.62);
  part(g, box(0.98, 0.46, 0.1, 0.04), 'matte', '#a8182a', 0, 1.17, -0.9, -0.12);
  part(g, box(0.94, 0.04, 0.46, 0.01), 'paint', '#d9a21f', 0, 0.56, -0.24);
  // painted back panel and sides
  part(g, new THREE.PlaneGeometry(1.06, 0.56), artMat, '#ffffff', 0, 0.82, -1.04, 0, Math.PI);
  for (const s of [-0.53, 0.53]) {
    part(g, new THREE.PlaneGeometry(0.46, 0.24), artMat, '#ffffff', s, 0.98, -0.66, 0, Math.sign(s) * Math.PI / 2);
    T([s, 0.9, -0.95], [s, 1.2, -0.42], 0.018, chrome);
    part(g, new THREE.TorusGeometry(0.42, 0.028, 6, 18, Math.PI), 'paint', '#e8b21c', s * 1.08, 0.37, -0.66, 0, Math.PI / 2);
  }
  // folding hood with bright ribs
  const hoodCols = ['#c8102e', '#f2b705', '#1d6fb8', '#1f8f4e', '#e85d9a'];
  const seg = (a0, a1, color) => {
    const h = new THREE.CylinderGeometry(0.6, 0.6, 1.08, 6, 1, true, a0, a1 - a0);
    h.rotateZ(Math.PI / 2);
    part(g, h, DOUBLE(), color, 0, 1.22, -0.72);
  };
  // cylinder angle 0 faces +z before rotation; sweep from above to straight behind
  for (let i = 0; i < 5; i++) seg(Math.PI * (0.92 + i * 0.13), Math.PI * (0.92 + (i + 1) * 0.13), hoodCols[i]);
  for (const s of [-0.54, 0.54]) {
    part(g, new THREE.CircleGeometry(0.6, 16, Math.PI * 0.42, Math.PI * 0.62), artMat, '#ffffff', s, 1.22, -0.72, 0, Math.PI / 2);
    T([s, 0.9, -0.9], [s, 1.79, -0.6], 0.012, chrome);
    for (let i = 0; i < 9; i++) part(g, cyl(0.004, 0.14, 4), 'paint', hoodCols[i % 5], s * 1.02, 1.0, -0.88 + i * 0.055);
  }
  wheels.push(wheel(g, 0, 0.36, 1.0, 0.36, 0.06, { spokes: 10, front: true }));
  for (const s of [-0.56, 0.56]) wheels.push(wheel(g, s, 0.37, -0.66, 0.37, 0.06, { spokes: 10 }));
  return { group: g, wheels, seat: [0, 0.96, 0.08], pose: 'pedal', length: 2.5, width: 1.22, height: 1.85 };
}

let doubleMat;
const DOUBLE = () => (doubleMat ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }));

function bikeModel(color) {
  const g = new THREE.Group(), wheels = [];
  part(g, box(0.3, 0.24, 0.52, 0.11), 'paint', color, 0, 0.82, 0.16, 0.12);
  part(g, box(0.24, 0.1, 0.66, 0.05), 'matte', '#141414', 0, 0.8, -0.34);
  part(g, box(0.2, 0.18, 0.4, 0.07), 'paint', color, 0, 0.66, -0.56, 0.2);
  part(g, box(0.24, 0.28, 0.34, 0.05), 'chrome', '#77797d', 0, 0.45, 0.08);
  for (let i = 0; i < 5; i++) part(g, box(0.3, 0.014, 0.28, 0), 'chrome', '#999', 0, 0.36 + i * 0.045, 0.1);
  rod(g, [0.17, 0.36, 0.14], [0.19, 0.4, -0.9], 0.052, 'chrome', '#c4c6ca');
  for (const s of [-0.09, 0.09]) {
    rod(g, [s, 0.31, 0.68], [s, 0.98, 0.44], 0.03, 'chrome', '#d0d2d6');
    rod(g, [s, 0.31, -0.66], [s, 0.56, -0.14], 0.028, 'matte', '#222');
    rod(g, [s * 1.4, 0.55, -0.62], [s * 1.4, 0.76, -0.48], 0.03, 'chrome', '#ccc');
  }
  rod(g, [-0.34, 1.05, 0.38], [0.34, 1.05, 0.38], 0.018, 'chrome', '#ccc');
  for (const s of [-0.32, 0.32]) {
    part(g, cyl(0.026, 0.14, 8), 'matte', '#0c0c0c', s, 1.05, 0.38, 0, 0, Math.PI / 2);
    part(g, box(0.1, 0.06, 0.02), 'chrome', '#ddd', s * 0.95, 1.18, 0.42);
    part(g, box(0.07, 0.07, 0.08, 0.02), 'head', '#ffb42a', s * 0.5, 0.92, 0.56);
  }
  part(g, ball(0.13, 14), 'paint', color, 0, 0.97, 0.52).scale.set(1, 0.9, 1);
  part(g, cyl(0.085, 0.05, 16), 'head', '#fff6e0', 0, 0.97, 0.65, Math.PI / 2);
  part(g, box(0.16, 0.05, 0.36, 0.02), 'paint', color, 0, 0.66, 0.7, 0.12);
  part(g, box(0.12, 0.07, 0.05, 0.02), 'tail', '#a00c0c', 0, 0.76, -0.8);
  rod(g, [-0.25, 0.36, 0.06], [0.25, 0.36, 0.06], 0.022, 'matte', '#111');
  wheels.push(wheel(g, 0, 0.31, 0.68, 0.31, 0.11, { front: true }));
  wheels.push(wheel(g, 0, 0.31, -0.66, 0.31, 0.14));
  return { group: g, wheels, seat: [0, 0.82, -0.22], pose: 'ride', length: 1.95, width: 0.7, height: 1.2 };
}

function busModel(color) {
  const g = new THREE.Group(), wheels = [];
  part(g, profile(hull(-4.2, 4.2, 0.6, -2.7, 2.8, 0.55, [[4.22, 1.3], [4.08, 2.9, 4.24, 2.8], [3.6, 3.08], [-3.9, 3.08], [-4.2, 2.8, -4.2, 3.08]]), 2.4, 0.18), 'paint', color);
  part(g, box(2.44, 0.28, 8.44, 0.04), 'paint', '#e9e4d4', 0, 1.42, 0);
  part(g, box(2.45, 0.1, 8.45, 0.02), 'paint', '#c8313f', 0, 1.14, 0);
  for (let i = 0; i < 8; i++) {
    const z = -3.45 + i * 0.93;
    for (const s of [-1.205, 1.205]) part(g, box(0.03, 0.78, 0.74, 0.01), 'glass', '#1b262c', s, 2.18, z);
    if (i % 2 === 0) for (const s of [-0.95, 0.95]) part(g, ball(0.13, 8), 'matte', ['#8d5a3c', '#6b4430', '#a06d4a'][i % 3], s * 1.29, 2.05, z);
  }
  part(g, box(2.1, 1.1, 0.04, 0.02), 'glass', '#22333c', 0, 2.15, 4.2);
  part(g, box(1.9, 0.8, 0.04, 0.02), 'glass', '#22333c', 0, 2.2, -4.21);
  part(g, box(0.8, 1.9, 0.04, 0.02), 'matte', '#151515', 0.0, 1.45, 4.22 - 0.02).visible = false;
  for (const s of [-0.85, 0.85]) {
    part(g, box(0.32, 0.18, 0.06), 'head', '#fff2cc', s, 0.92, 4.21);
    part(g, box(0.16, 0.3, 0.05), 'tail', '#900c0c', s * 1.15, 1.0, -4.21);
  }
  part(g, box(2.3, 0.2, 0.2, 0.06), 'matte', '#1a1a1a', 0, 0.62, 4.2);
  plate(g, 'মোহাম্মদপুর - গুলিস্তান', 4.25, 2.86, 0);
  for (const [z, front] of [[2.8, true], [-2.7, false]]) for (const s of [-1.05, 1.05]) wheels.push(wheel(g, s, 0.52, z, 0.52, 0.3, { front, rim: '#8a8d92' }));
  return { group: g, wheels, seat: [-0.6, 1.3, 3.2], pose: 'hidden', length: 8.6, width: 2.45, height: 3.1 };
}

const BUILDERS = { saloon: saloonModel, royce: royceModel, ferrari: ferrariModel, cng: cngModel, rickshaw: rickshawModel, bike: bikeModel, bus: busModel };
export const DEFAULT_COLORS = { saloon: '#5f7f95', royce: '#10131a', ferrari: '#c4101c', cng: '#0f7a4a', rickshaw: '#1c4d3a', bike: '#b4141e', bus: '#2a62a8' };

// Merge every mesh under `root` (in root space) into one mesh per material.
export function mergeByMaterial(root, skip = new Set()) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map(), gone = [];
  const walk = (o) => {
    if (skip.has(o)) return;
    if (o.isMesh && o.visible && o.geometry.attributes.color) {
      const g = o.geometry.clone();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      if (!groups.has(o.material)) groups.set(o.material, []);
      groups.get(o.material).push(g);
      gone.push(o);
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  for (const o of gone) { o.removeFromParent(); o.geometry.dispose(); }
  return [...groups].map(([material, list]) => {
    const geometry = mergeGeometries(list);
    for (const g of list) g.dispose();
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  });
}

export function makeVehicle(type, color, art) {
  const v = BUILDERS[type](color || DEFAULT_COLORS[type], art);
  for (const w of v.wheels) for (const m of mergeByMaterial(w.spin)) w.spin.add(m);
  const skip = new Set(v.wheels.map((w) => w.pivot));
  for (const m of mergeByMaterial(v.group, skip)) v.group.add(m);
  return v;
}
