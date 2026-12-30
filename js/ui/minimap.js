import { ROADS, ZONES, BOUNDS, RIVER_X } from '../world/map.js';
import { canvas, FONT } from '../world/textures.js';

const K = 1.6;                       // pixels per metre on the painted base map
const PAD = 90;
const px = (x) => (x - BOUNDS.minX + PAD) * K;
const pz = (z) => (z - BOUNDS.minZ + PAD) * K;
const ZONE_COL = { townhall: '#e8761d', krishi: '#2f9e44', mosque: '#f4efe0', school: '#3f7fd0', cricket: '#8fbf4a', garage: '#d4223a', wedding: '#e05a9a', supershop: '#c8102e', biryani: '#8c1c3a' };

export class Minimap {
  constructor(el, buildings) {
    this.el = el;
    this.g = el.getContext('2d');
    const c = (this.base = canvas((BOUNDS.maxX - BOUNDS.minX + PAD * 2) * K, (BOUNDS.maxZ - BOUNDS.minZ + PAD * 2) * K));
    const g = c.getContext('2d');
    g.fillStyle = '#f0dcae'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#2e8bb0'; g.fillRect(0, 0, px(RIVER_X + 6), c.height);
    g.strokeStyle = '#bfe8f2'; g.lineWidth = 2;
    for (let y = 10; y < c.height; y += 24) for (let x = (y % 48) / 2; x < px(RIVER_X) - 10; x += 30) { g.beginPath(); g.arc(x, y, 8, 0.3, 2.8); g.stroke(); }
    g.fillStyle = '#d9a86c';
    for (const b of buildings) {
      g.save(); g.translate(px(b.x), pz(b.z)); g.rotate(-b.rot);
      g.fillRect((-b.w / 2) * K, (-b.d / 2) * K, b.w * K - 1, b.d * K - 1);
      g.restore();
    }
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const [extra, color] of [[5, '#7a1f1a'], [0, '#fffaf0']]) {
      for (const r of ROADS) {
        g.strokeStyle = r.kind === 'embank' && !extra ? '#ffd23f' : color;
        g.lineWidth = r.w * K * 0.8 + extra;
        g.beginPath();
        r.pts.forEach(([x, z], i) => (i ? g.lineTo(px(x), pz(z)) : g.moveTo(px(x), pz(z))));
        g.stroke();
      }
    }
    for (const [k, col] of Object.entries(ZONE_COL)) {
      const [x, z, w, d] = ZONES[k].rect;
      g.fillStyle = col; g.strokeStyle = '#4a120e'; g.lineWidth = 3;
      g.beginPath(); g.roundRect(px(x - w / 2), pz(z - d / 2), w * K, d * K, 8); g.fill(); g.stroke();
    }
  }

  // Whole neighbourhood with names, for the menu.
  full(target, player, marks) {
    const g = target.getContext('2d');
    const sx = (PAD - 14) * K, sy = (PAD - 10) * K, sw = this.base.width - sx * 2, sh = this.base.height - sy * 2;
    const k = Math.min(target.width / sw, target.height / sh);
    const ox = (target.width - sw * k) / 2 - sx * k, oy = (target.height - sh * k) / 2 - sy * k;
    g.clearRect(0, 0, target.width, target.height);
    g.drawImage(this.base, sx, sy, sw, sh, ox + sx * k, oy + sy * k, sw * k, sh * k);
    const X = (x) => ox + px(x) * k, Y = (z) => oy + pz(z) * k;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const label = (text, x, y, size, color = '#4a120e', rot = 0) => {
      g.save(); g.translate(x, y); g.rotate(rot);
      g.font = `800 ${size * 1.3}px ${FONT}`; g.lineWidth = 4; g.strokeStyle = '#fff8e6';
      g.strokeText(text, 0, 0); g.fillStyle = color; g.fillText(text, 0, 0); g.restore();
    };
    for (const [name, x, z, v] of [['রিং রোড · Ring Road', 60, -212, 0], ['তাজমহল রোড · Tajmahal Rd', 20, -40, 1], ['নূরজাহান রোড · Nurjahan Rd', 120, -40, 1], ['সলিমুল্লাহ রোড · Salimullah Rd', 45, 60, 0], ['ঢাকা উদ্যান', -205, -145, 0], ['চাঁদ উদ্যান', -205, -33, 0], ['বেড়িবাঁধ · Beribadh', -272, 60, 1]]) {
      label(name, X(x), Y(z), 13, '#4a120e', v ? -Math.PI / 2 : 0);
    }
    for (const z of Object.values(ZONES)) if (z.bn && !z.hidden) label(z.bn, X(z.rect[0]), Y(z.rect[1]), 12, '#0d4f3c');
    for (const m of marks) {
      g.fillStyle = m.color; g.strokeStyle = '#fff'; g.lineWidth = 2;
      g.beginPath(); g.arc(X(m.x), Y(m.z), 9, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.font = `800 11px ${FONT}`; g.fillText(m.label, X(m.x), Y(m.z) + 1);
    }
    this.arrow(g, X(player.x), Y(player.z), player.h, 1.1);
    return { toWorld: (cx, cy) => ({ x: (cx - ox) / k / K + BOUNDS.minX - PAD, z: (cy - oy) / k / K + BOUNDS.minZ - PAD }) };
  }

  arrow(g, x, y, h, s = 1) {
    g.save(); g.translate(x, y); g.rotate(Math.PI - h); g.scale(s, s);
    g.fillStyle = '#d4223a'; g.strokeStyle = '#fff'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 9); g.lineTo(0, 4); g.lineTo(-8, 9); g.closePath(); g.stroke(); g.fill();
    g.restore();
  }

  draw(player, target, marks) {
    const g = this.g, W = this.el.width, H = this.el.height;
    const scale = W / (130 * K);                 // 130 m across
    g.save();
    g.clearRect(0, 0, W, H);
    g.translate(W / 2, H / 2);
    g.scale(scale, scale);
    g.translate(-px(player.x), -pz(player.z));
    g.drawImage(this.base, 0, 0);
    g.restore();
    const to = (x, z) => [W / 2 + (px(x) - px(player.x)) * scale, H / 2 + (pz(z) - pz(player.z)) * scale];
    const pin = (x, z, color, r, clampIt) => {
      let [mx, my] = to(x, z);
      if (clampIt) { mx = Math.max(12, Math.min(W - 12, mx)); my = Math.max(14, Math.min(H - 12, my)); }
      g.fillStyle = color; g.strokeStyle = '#fff'; g.lineWidth = 2;
      g.beginPath(); g.arc(mx, my, r, 0, 7); g.fill(); g.stroke();
    };
    for (const m of marks) pin(m.x, m.z, m.color, 6, false);
    if (target) pin(target.x, target.z, '#ffb000', 9, true);
    this.arrow(g, W / 2, H / 2, player.h, W / 180);
  }
}
