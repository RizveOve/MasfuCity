import * as THREE from 'three';
import { rng } from '../core/util.js';

const images = {};
const NAMES = ['asphalt', 'plaster', 'stain', 'brick', 'corrugated', 'paving', 'dirt', 'concrete', 'rust', 'wood', 'grass', 'white'];
export const FONT = '"Baloo Da 2", "Kohinoor Bangla", "Bangla Sangam MN", sans-serif';

export async function loadImages(progress) {
  const jobs = [];
  let done = 0;
  for (const n of NAMES) {
    for (const k of ['diff', 'nor', 'arm']) {
      jobs.push(new Promise((res, rej) => {
        const im = new Image();
        im.onload = () => { images[`${n}_${k}`] = im; progress(++done / 36); res(); };
        im.onerror = () => rej(new Error(`texture ${n}_${k} failed to load`));
        im.src = `assets/tex/${n}_${k}.jpg`;
      }));
    }
  }
  const font = new FontFace('Baloo Da 2', 'url(assets/font/BalooDa2.ttf)', { weight: '400 800' });
  jobs.push(font.load().then((f) => document.fonts.add(f)).catch(() => {}));
  await Promise.all(jobs);
}

let maxAniso = 4;
export const setAnisotropy = (a) => { maxAniso = Math.min(8, a); };

export function tex(source, { srgb = false, repeat = true } = {}) {
  const t = new THREE.Texture(source);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  t.needsUpdate = true;
  return t;
}

// Poly Haven "arm" maps already pack AO, roughness and metalness in RGB.
export function pbr(name, opts = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: tex(images[`${name}_diff`], { srgb: true }),
    normalMap: tex(images[`${name}_nor`]),
    roughnessMap: tex(images[`${name}_arm`]),
    vertexColors: true,
    ...opts,
  });
  m.aoMap = m.roughnessMap;
  m.aoMap.channel = 0;
  return m;
}

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function normalFromHeight(src, size, strength) {
  const c = canvas(size, size), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0, size, size);
  const s = g.getImageData(0, 0, size, size).data;
  const out = g.createImageData(size, size);
  const h = (x, y) => s[(((y + size) % size) * size + ((x + size) % size)) * 4];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = ((h(x - 1, y) - h(x + 1, y)) / 255) * strength;
      const dy = ((h(x, y + 1) - h(x, y - 1)) / 255) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      out.data[i] = (dx / l * 0.5 + 0.5) * 255;
      out.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255;
      out.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
      out.data[i + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
  return c;
}

function grime(g, W, H, r, amount) {
  // rain streaks under ledges, damp patches and soot
  for (let i = 0; i < amount; i++) {
    const x = r() * W, y = r() * H, len = r.range(30, 190), w = r.range(2, 16);
    const gr = g.createLinearGradient(0, y, 0, y + len);
    gr.addColorStop(0, `rgba(45,38,28,${r.range(0.1, 0.38)})`);
    gr.addColorStop(1, 'rgba(45,38,28,0)');
    g.fillStyle = gr;
    g.fillRect(x, y, w, len);
  }
  for (let i = 0; i < amount / 4; i++) {
    const x = r() * W, y = r() * H, rad = r.range(20, 110);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const dark = r() < 0.65;
    gr.addColorStop(0, dark ? 'rgba(50,55,35,0.22)' : 'rgba(255,250,235,0.2)');
    gr.addColorStop(1, 'rgba(120,110,90,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

// One facade tile covers 4 bays x 4 floors (12 m x 12 m).
export function facade(style, seed) {
  const S = 1024, B = 256;
  const r = rng(seed);
  const col = canvas(S, S), hgt = canvas(S, S), rough = canvas(S, S), glow = canvas(S, S);
  const c = col.getContext('2d'), h = hgt.getContext('2d'), m = rough.getContext('2d'), e = glow.getContext('2d');

  const wall = images[style === 'brick' ? 'brick_diff' : style === 'ribbon' ? 'stain_diff' : 'plaster_diff'];
  for (let x = 0; x < S; x += 512) for (let y = 0; y < S; y += 512) c.drawImage(wall, x, y, 512, 512);
  if (style !== 'brick') { c.fillStyle = 'rgba(238,232,220,0.58)'; c.fillRect(0, 0, S, S); }
  h.fillStyle = '#808080'; h.fillRect(0, 0, S, S);
  if (style === 'brick') h.drawImage(wall, 0, 0, S, S);
  m.fillStyle = 'rgb(0,225,0)'; m.fillRect(0, 0, S, S);
  e.fillStyle = '#000'; e.fillRect(0, 0, S, S);

  const rect = (ctx, color, x, y, w, ht) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, ht); };

  const window_ = (x, y, w, ht, lit) => {
    rect(h, '#b0b0b0', x - 12, y - 12, w + 24, ht + 24);          // surround
    rect(c, 'rgba(120,112,100,0.55)', x - 12, y - 12, w + 24, ht + 24);
    rect(h, '#303030', x, y, w, ht);                               // recess
    const glass = c.createLinearGradient(x, y, x + w, y + ht);
    glass.addColorStop(0, '#2d3a42'); glass.addColorStop(0.55, '#141a1e'); glass.addColorStop(1, '#3a474c');
    rect(c, glass, x, y, w, ht);
    rect(m, 'rgb(0,45,120)', x, y, w, ht);
    if (r() < 0.45) {                                              // curtain
      const cur = r.pick(['#8d5a5a', '#5a7f8d', '#b59d6a', '#6d8a5f', '#c9c2b4', '#7a5f8a']);
      const cw = w * r.range(0.3, 0.6), cx = r() < 0.5 ? x : x + w - cw;
      rect(c, cur, cx, y, cw, ht);
      rect(m, 'rgb(0,200,0)', cx, y, cw, ht);
    }
    if (lit) {
      const tone = r.pick(['#ffd9a0', '#ffc878', '#e8f4ff', '#f2ffe8', '#ffe6bd']);
      rect(e, tone, x, y, w, ht);
      rect(e, 'rgba(0,0,0,0.45)', x, y + ht * 0.55, w * r(), ht * 0.45);
    }
    // frame and mullions
    c.strokeStyle = r.pick(['#5b4632', '#4a5a52', '#dcd6c8']); c.lineWidth = 6;
    c.strokeRect(x, y, w, ht);
    for (const t of [0.5]) { rect(c, c.strokeStyle, x + w * t - 3, y, 6, ht); rect(e, '#000', x + w * t - 3, y, 6, ht); }
    // iron grille
    const bars = r.int(6, 9);
    for (let i = 1; i < bars; i++) {
      const bx = x + (w * i) / bars;
      rect(c, '#2b2926', bx - 1.5, y, 3, ht); rect(e, '#000', bx - 1.5, y, 3, ht); rect(h, '#999', bx - 1.5, y, 3, ht);
    }
    for (const t of [0.25, 0.75]) { rect(c, '#2b2926', x, y + ht * t, w, 3); rect(e, '#000', x, y + ht * t, w, 3); }
    // sunshade and the streak it leaves behind
    rect(c, '#a29a8a', x - 20, y - 30, w + 40, 16);
    rect(h, '#f0f0f0', x - 20, y - 30, w + 40, 16);
    rect(c, 'rgba(30,25,18,0.4)', x - 20, y - 14, w + 40, 10);
    const gr = c.createLinearGradient(0, y + ht + 12, 0, y + ht + 80);
    gr.addColorStop(0, 'rgba(50,40,28,0.35)'); gr.addColorStop(1, 'rgba(50,40,28,0)');
    rect(c, gr, x - 8, y + ht + 12, w + 16, 68);
  };

  for (let fy = 0; fy < 4; fy++) {
    for (let bx = 0; bx < 4; bx++) {
      const x = bx * B, y = fy * B;
      const lit = r() < 0.55;
      if (style === 'grill') window_(x + 58, y + 68, 140, 130, lit);
      else if (style === 'balcony') {
        rect(c, 'rgba(60,55,48,0.35)', x + 10, y + 24, 236, 222);
        rect(h, '#505050', x + 10, y + 24, 236, 222);
        window_(x + 30, y + 58, 84, 188, lit);
        window_(x + 148, y + 72, 80, 100, r() < 0.4);
      } else if (style === 'ribbon') {
        window_(x + 18, y + 72, 220, 112, lit);
      } else {
        window_(x + 34, y + 82, 72, 104, lit);
        window_(x + 150, y + 82, 72, 104, r() < 0.4);
      }
    }
    // floor slab
    rect(c, style === 'brick' ? '#9a948a' : 'rgba(150,142,128,0.85)', 0, fy * B + B - 14, S, 14);
    rect(h, '#e0e0e0', 0, fy * B + B - 14, S, 14);
    rect(c, 'rgba(35,28,20,0.3)', 0, fy * B, S, 8);
  }
  grime(c, S, S, r, style === 'brick' ? 60 : 130);
  // drain pipes and cable runs
  for (const px of [6, 516]) { rect(c, '#5d5850', px, 0, 11, S); rect(h, '#d0d0d0', px, 0, 11, S); }
  c.strokeStyle = 'rgba(20,18,16,0.7)'; c.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const y = r() * S;
    c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(300, y + r.range(-40, 40), 700, y + r.range(-40, 40), S, y); c.stroke();
  }

  const small = (src, s) => { const out = canvas(s, s); out.getContext('2d').drawImage(src, 0, 0, s, s); return out; };
  return {
    map: tex(col, { srgb: true }),
    normalMap: tex(normalFromHeight(hgt, 512, 3.2)),
    roughnessMap: tex(small(rough, 256)),
    emissiveMap: tex(small(glow, 256), { srgb: true }),
  };
}

export const SHOPS = [
  ['রহিম স্টোর', 'RAHIM STORE'], ['মায়ের দোয়া ফার্মেসি', 'PHARMACY'], ['শাপলা টেইলার্স', 'TAILORS'], ['দোয়েল ইলেকট্রিক', 'ELECTRIC'],
  ['কাকলি ফ্যাশন', 'FASHION'], ['নিউ পদ্মা হোটেল', 'HOTEL'], ['সোনালী লাইব্রেরি', 'BOOKS'], ['ভাই ভাই হার্ডওয়্যার', 'HARDWARE'],
  ['মিষ্টিমুখ', 'SWEETS'], ['রূপসী বিউটি পার্লার', 'PARLOUR'], ['টিপটপ লন্ড্রি', 'LAUNDRY'], ['জোনাকি স্টুডিও', 'STUDIO'],
  ['বন্ধন বেকারি', 'BAKERY'], ['আলো টেলিকম', 'TELECOM'], ['মেঘনা সাইকেল', 'CYCLES'], ['ঝিলমিল কসমেটিকস', 'COSMETICS'],
];

const BOARD = [['#c8262b', '#fff6d8'], ['#0f6b4f', '#ffe27a'], ['#1d3f8f', '#ffffff'], ['#f2b705', '#7a1010'], ['#f5f1e6', '#b3122a'], ['#6b1f6e', '#ffe9f4'], ['#08747c', '#fff3c4'], ['#20201e', '#ff8a2a']];

export function signAtlas() {
  const r = rng(77);
  const c = canvas(1024, 1024), g = c.getContext('2d');
  for (let i = 0; i < 16; i++) {
    const x = (i % 2) * 512, y = Math.floor(i / 2) * 128;
    const [bg, fg] = BOARD[(i * 3) % BOARD.length];
    g.fillStyle = bg; g.fillRect(x, y, 512, 128);
    g.strokeStyle = fg; g.lineWidth = 5; g.strokeRect(x + 8, y + 8, 496, 112);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `800 58px ${FONT}`;
    g.fillText(SHOPS[i][0], x + 256, y + 52, 470);
    g.font = `700 24px ${FONT}`;
    g.fillText(SHOPS[i][1], x + 256, y + 99, 470);
    g.save(); g.beginPath(); g.rect(x, y, 512, 128); g.clip();
    grime(g, 0, 0, r, 0);
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(60,45,30,${r() * 0.14})`; g.fillRect(x + r() * 512, y + r() * 128, r() * 40, r() * 8); }
    g.restore();
  }
  return tex(c, { srgb: true, repeat: false });
}

// Eight open shop interiors in a row (plus emissive copy for tube light).
export function shopAtlas() {
  const r = rng(91);
  const W = 256, H = 256, c = canvas(W * 4, H * 2), g = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    const x = (i % 4) * W, y = Math.floor(i / 4) * H;
    if (i === 7 || i === 3) {                       // shutter pulled down
      g.drawImage(images.corrugated_diff, x, y, W, H);
      g.fillStyle = i === 7 ? 'rgba(40,90,120,0.45)' : 'rgba(110,60,40,0.4)'; g.fillRect(x, y, W, H);
      for (let k = 0; k < H; k += 14) { g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x, y + k, W, 3); }
      g.fillStyle = '#eee4c8'; g.font = `800 30px ${FONT}`; g.textAlign = 'center';
      g.fillText(i === 7 ? 'ভাড়া হবে' : 'বিল লাগাবেন না', x + W / 2, y + H / 2, W - 20);
      continue;
    }
    const back = g.createLinearGradient(0, y, 0, y + H);
    back.addColorStop(0, '#d8e4d4'); back.addColorStop(1, '#4d463c');
    g.fillStyle = back; g.fillRect(x, y, W, H);
    for (let sh = 0; sh < 4; sh++) {
      const sy = y + 34 + sh * 42;
      g.fillStyle = '#5a4634'; g.fillRect(x + 8, sy + 30, W - 16, 6);
      let px = x + 12;
      while (px < x + W - 26) {
        const pw = r.range(9, 24), ph = r.range(12, 28);
        g.fillStyle = `hsl(${r.int(0, 360)} ${r.int(30, 75)}% ${r.int(32, 68)}%)`;
        g.fillRect(px, sy + 30 - ph, pw - 2, ph);
        g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(px + 2, sy + 30 - ph + 4, pw - 6, 4);
        px += pw;
      }
    }
    // counter and shopkeeper
    g.fillStyle = '#2f2a24'; g.beginPath(); g.arc(x + 70, y + 148, 17, 0, 7); g.fill();
    g.fillStyle = `hsl(${r.int(0, 360)} 40% 45%)`; g.fillRect(x + 46, y + 162, 50, 50);
    g.drawImage(images.wood_diff, x, y + 196, W, 60);
    g.fillStyle = 'rgba(20,12,4,0.25)'; g.fillRect(x, y + 196, W, 60);
    g.fillStyle = '#3b352c'; g.fillRect(x, y, 7, H); g.fillRect(x + W - 7, y, 7, H); g.fillRect(x, y, W, 8);
  }
  return tex(c, { srgb: true, repeat: false });
}

// Balcony / window grille with alpha cut-out.
export function grilleTexture() {
  const c = canvas(256, 128), g = c.getContext('2d');
  g.strokeStyle = '#d8d4cc'; g.lineWidth = 7;
  g.strokeRect(0, 4, 256, 120);
  g.lineWidth = 4;
  for (let x = 16; x < 256; x += 32) {
    g.beginPath(); g.moveTo(x, 4); g.lineTo(x, 124); g.stroke();
    g.beginPath(); g.arc(x + 16, 64, 13, 0, 7); g.stroke();
  }
  g.beginPath(); g.moveTo(0, 36); g.lineTo(256, 36); g.moveTo(0, 94); g.lineTo(256, 94); g.stroke();
  const t = tex(c, { srgb: true });
  return t;
}

export function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = canvas(128, 128), g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return tex(c, { repeat: false });
}

export function streakTexture() {
  const c = canvas(64, 256), g = c.getContext('2d');
  const r = rng(5);
  for (let y = 0; y < 256; y += 3) {
    const fade = Math.sin((y / 256) * Math.PI);
    const w = 40 * fade * r.range(0.4, 1.1);
    const gr = g.createLinearGradient(32 - w / 2, 0, 32 + w / 2, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.5, `rgba(255,255,255,${0.9 * fade * r.range(0.4, 1)})`);
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(32 - w / 2, y, w, 2.4);
  }
  return tex(c, { repeat: false });
}

export function waterNormal() {
  const c = canvas(256, 256), g = c.getContext('2d');
  const d = g.createImageData(256, 256);
  const T = (Math.PI * 2) / 256;
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      // domain-warped so the ripples never line up into a visible grid
      const wx = x + Math.sin((y * 2 + x) * T) * 14, wy = y + Math.sin((x * 3 - y) * T) * 11;
      const v = Math.sin((wx * 2 + wy) * T) * 0.8 + Math.sin((wx * 3 - wy * 4) * T) * 0.5
        + Math.sin((wx * -5 - wy * 2) * T) * 0.3 + Math.sin((wx * 4 + wy * 7) * T) * 0.18;
      const i = (y * 256 + x) * 4;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = 128 + v * 55;
      d.data[i + 3] = 255;
    }
  }
  g.putImageData(d, 0, 0);
  return tex(normalFromHeight(c, 256, 4));
}

export const ART_STYLES = {
  lotus:   { name: 'Lotus pond', bg: '#0f6b4f', price: 0 },
  peacock: { name: 'Peacock garden', bg: '#1d3f8f', price: 150 },
  river:   { name: 'River boats', bg: '#e8761d', price: 150 },
  tiger:   { name: 'Sundarban tiger', bg: '#8c1c3a', price: 250 },
  stars:   { name: 'Night stars', bg: '#24123f', price: 200 },
};

// Original rickshaw-art panels painted in code.
export function artTexture(style) {
  const c = canvas(512, 256), g = c.getContext('2d');
  const s = ART_STYLES[style] || ART_STYLES.lotus;
  g.fillStyle = s.bg; g.fillRect(0, 0, 512, 256);
  const petal = (x, y, ang, len, wid, fill) => {
    g.save(); g.translate(x, y); g.rotate(ang); g.fillStyle = fill;
    g.beginPath(); g.moveTo(0, 0);
    g.quadraticCurveTo(wid, -len * 0.5, 0, -len); g.quadraticCurveTo(-wid, -len * 0.5, 0, 0);
    g.fill(); g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1.5; g.stroke(); g.restore();
  };
  const flower = (x, y, len, a, b) => {
    for (let i = -3; i <= 3; i++) petal(x, y, i * 0.42, len, len * 0.34, i % 2 ? a : b);
    g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(x, y - 6, len * 0.14, 0, 7); g.fill();
  };
  if (style === 'peacock') {
    for (let i = -7; i <= 7; i++) {
      petal(256, 220, i * 0.2, 190, 26, '#12a38a');
      const a = i * 0.2 - Math.PI / 2;
      for (const [rad, col] of [[18, '#f4c430'], [12, '#1b2a8a'], [6, '#35d0c0']]) {
        g.fillStyle = col; g.beginPath(); g.arc(256 + Math.cos(a) * 150, 220 + Math.sin(a) * 150, rad, 0, 7); g.fill();
      }
    }
    petal(256, 224, 0, 110, 36, '#2350d8');
    g.fillStyle = '#2350d8'; g.beginPath(); g.arc(256, 108, 17, 0, 7); g.fill();
  } else if (style === 'river') {
    g.fillStyle = '#ffdd55'; g.beginPath(); g.arc(380, 92, 46, 0, 7); g.fill();
    g.fillStyle = '#1577b8'; g.fillRect(0, 140, 512, 116);
    g.strokeStyle = '#bfe8ff'; g.lineWidth = 4;
    for (let y = 160; y < 250; y += 22) for (let x = (y % 44); x < 512; x += 60) { g.beginPath(); g.arc(x, y, 16, 0.2, 2.9); g.stroke(); }
    for (const [x, y, k] of [[150, 165, 1.2], [340, 190, 0.8]]) {
      g.fillStyle = '#5a2d16'; g.beginPath(); g.moveTo(x - 80 * k, y - 18 * k); g.quadraticCurveTo(x, y + 42 * k, x + 80 * k, y - 18 * k); g.quadraticCurveTo(x, y + 6 * k, x - 80 * k, y - 18 * k); g.fill();
      g.fillStyle = '#f3ead2'; g.beginPath(); g.moveTo(x, y - 110 * k); g.quadraticCurveTo(x + 66 * k, y - 66 * k, x, y - 12 * k); g.fill();
    }
  } else if (style === 'tiger') {
    for (let x = 20; x < 512; x += 46) petal(x, 260, (x - 256) / 900, 130, 14, '#1f7a3a');
    g.fillStyle = '#f08a1d'; g.beginPath(); g.ellipse(256, 138, 92, 82, 0, 0, 7); g.fill();
    for (const d of [-1, 1]) {
      g.beginPath(); g.arc(256 + d * 70, 68, 26, 0, 7); g.fill();
      for (let i = 0; i < 4; i++) petal(256 + d * 92, 95 + i * 28, -d * 1.57, 50, 9, '#1a120c');
      g.fillStyle = '#fff7d0'; g.beginPath(); g.ellipse(256 + d * 34, 118, 19, 12, d * 0.2, 0, 7); g.fill();
      g.fillStyle = '#15100a'; g.beginPath(); g.arc(256 + d * 34, 118, 8, 0, 7); g.fill();
      g.fillStyle = '#f08a1d';
    }
    for (let i = -1; i <= 1; i++) petal(256 + i * 22, 100, Math.PI, -40, 7, '#1a120c');
    g.fillStyle = '#fff1dc'; g.beginPath(); g.ellipse(256, 176, 44, 30, 0, 0, 7); g.fill();
    g.fillStyle = '#7a2b30'; g.beginPath(); g.arc(256, 162, 11, 0, 7); g.fill();
  } else if (style === 'stars') {
    const r = rng(12);
    for (let i = 0; i < 70; i++) {
      const x = r() * 512, y = r() * 200, k = r.range(2, 9);
      g.fillStyle = r.pick(['#ffe66d', '#ff7ab8', '#7ae7ff', '#ffffff']);
      g.beginPath();
      for (let p = 0; p < 10; p++) { const a = (p / 10) * 6.283, q = p % 2 ? k * 0.45 : k; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
      g.fill();
    }
    g.fillStyle = '#ffe66d'; g.beginPath(); g.arc(256, 110, 62, 0, 7); g.fill();
    g.fillStyle = s.bg; g.beginPath(); g.arc(284, 96, 54, 0, 7); g.fill();
    flower(120, 240, 62, '#ff4f87', '#ff9ec2'); flower(392, 240, 62, '#ff4f87', '#ff9ec2');
  } else {
    g.fillStyle = '#0d5f8a'; g.fillRect(0, 176, 512, 80);
    for (const [x, y] of [[70, 215], [180, 236], [335, 232], [450, 210]]) { g.fillStyle = '#2f9e44'; g.beginPath(); g.ellipse(x, y, 52, 17, 0, 0.35, 6.1); g.lineTo(x, y); g.fill(); }
    flower(256, 205, 120, '#ff5c8a', '#ffa1bd'); flower(100, 190, 66, '#ff7a59', '#ffd0a6'); flower(414, 188, 66, '#ff7a59', '#ffd0a6');
  }
  g.lineWidth = 12; g.strokeStyle = '#ffd23f'; g.strokeRect(6, 6, 500, 244);
  g.lineWidth = 4; g.strokeStyle = '#e5243b'; g.strokeRect(17, 17, 478, 222);
  for (let x = 16; x < 512; x += 24) for (const y of [8, 248]) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); }
  return tex(c, { srgb: true, repeat: false });
}

export function textSign(lines, bg, fg, w = 512, h = 160) {
  const c = canvas(w, h), g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `800 ${h * 0.4}px ${FONT}`;
  g.fillText(lines[0], w / 2, lines[1] ? h * 0.4 : h / 2, w - 40);
  if (lines[1]) { g.font = `700 ${h * 0.19}px ${FONT}`; g.fillText(lines[1], w / 2, h * 0.76, w - 40); }
  return tex(c, { srgb: true, repeat: false });
}
