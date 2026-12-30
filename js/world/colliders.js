// Static world collision: rotated boxes in a uniform grid.
const CELL = 8;

export class Colliders {
  constructor() { this.grid = new Map(); }

  add(x, z, w, d, rot = 0, h = 3) {
    const o = { x, z, hw: w / 2, hd: d / 2, c: Math.cos(rot), s: Math.sin(rot), h };
    const r = Math.hypot(o.hw, o.hd);
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const k = i * 4096 + j;
        let list = this.grid.get(k);
        if (!list) this.grid.set(k, (list = []));
        list.push(o);
      }
    }
    return o;
  }

  near(x, z) {
    return this.grid.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)) || EMPTY;
  }

  // Push a circle out of everything it overlaps. Returns the contact normal, or null.
  resolve(p, r) {
    let hit = null;
    for (const o of this.near(p.x, p.z)) {
      const dx = p.x - o.x, dz = p.z - o.z;
      // into box space (inverse of a rotation about Y)
      const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
      const qx = Math.max(-o.hw, Math.min(o.hw, lx)), qz = Math.max(-o.hd, Math.min(o.hd, lz));
      let ex = lx - qx, ez = lz - qz;
      const d = Math.hypot(ex, ez);
      let push;
      if (d > r) continue;
      if (d > 1e-5) { ex /= d; ez /= d; push = r - d; }
      else {
        const px = o.hw - Math.abs(lx), pz = o.hd - Math.abs(lz);
        if (px < pz) { ex = Math.sign(lx) || 1; ez = 0; push = px + r; }
        else { ex = 0; ez = Math.sign(lz) || 1; push = pz + r; }
      }
      const nx = ex * o.c + ez * o.s, nz = -ex * o.s + ez * o.c;
      p.x += nx * push; p.z += nz * push;
      hit = { x: nx, z: nz };
    }
    return hit;
  }

  blocked(x, z, r = 0.4) {
    const p = { x, z };
    return this.resolve(p, r) !== null;
  }

  // Tallest thing under a point, used by the camera.
  heightAt(x, z) {
    let h = 0;
    for (const o of this.near(x, z)) {
      const dx = x - o.x, dz = z - o.z;
      if (Math.abs(dx * o.c - dz * o.s) <= o.hw && Math.abs(dx * o.s + dz * o.c) <= o.hd) h = Math.max(h, o.h);
    }
    return h;
  }
}

const EMPTY = [];
