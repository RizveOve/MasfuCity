export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const angleDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
export const dist2d = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// Seeded random so the city is identical on every visit.
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (x, y) => x + f() * (y - x);
  f.int = (x, y) => Math.floor(f.range(x, y + 1));
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  return f;
}
