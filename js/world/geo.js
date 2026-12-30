import * as THREE from 'three';

// Batches static geometry per material so a whole city block is a handful of draw calls.
export class GeoBuilder {
  constructor() { this.buckets = new Map(); }

  bucket(key) {
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, (b = { p: [], n: [], u: [], c: [] }));
    return b;
  }

  // p = four corners counter-clockwise, uv = four pairs, col = [r,g,b] or four of them
  quad(key, p, uv, col = WHITE) {
    const b = this.bucket(key);
    const [a, c1, d] = [p[0], p[1], p[3]];
    const ux = c1[0] - a[0], uy = c1[1] - a[1], uz = c1[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const per = Array.isArray(col[0]);
    for (const i of [0, 1, 2, 0, 2, 3]) {
      b.p.push(p[i][0], p[i][1], p[i][2]);
      b.n.push(nx, ny, nz);
      b.u.push(uv[i][0], uv[i][1]);
      const c = per ? col[i] : col;
      b.c.push(c[0], c[1], c[2]);
    }
  }

  // Horizontal quad with world-space texture coordinates.
  flat(key, pts, y, scale, col = WHITE) {
    this.quad(key, pts.map(([x, z]) => [x, y, z]), pts.map(([x, z]) => [x / scale, -z / scale]), col);
  }

  // Box standing on y, rotated about its vertical axis. opts.ao darkens the bottom edge.
  box(key, cx, y, cz, w, h, d, rot, col = WHITE, opts = {}) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const at = (lx, ly, lz) => [cx + lx * c + lz * s, y + ly, cz - lx * s + lz * c];
    const hw = w / 2, hd = d / 2;
    const uvs = opts.uv || 3;
    const low = opts.ao ? [col[0] * opts.ao, col[1] * opts.ao, col[2] * opts.ao] : col;
    const side = (x0, z0, x1, z1, len, k) => {
      const u = len / uvs, v = h / uvs, o = opts.off || 0;
      this.quad(k, [at(x0, 0, z0), at(x1, 0, z1), at(x1, h, z1), at(x0, h, z0)],
        [[o, 0], [o + u, 0], [o + u, v], [o, v]], [low, low, col, col]);
    };
    if (opts.front !== null) side(-hw, hd, hw, hd, w, opts.front || key);
    side(hw, -hd, -hw, -hd, w, opts.back || key);
    side(hw, hd, hw, -hd, d, opts.right || key);
    side(-hw, -hd, -hw, hd, d, opts.left || key);
    if (opts.top !== null) {
      this.quad(opts.top || key, [at(-hw, h, hd), at(hw, h, hd), at(hw, h, -hd), at(-hw, h, -hd)],
        [[0, 0], [w / uvs, 0], [w / uvs, d / uvs], [0, d / uvs]], opts.topCol || col);
    }
    if (opts.bottom) {
      this.quad(key, [at(-hw, 0, -hd), at(hw, 0, -hd), at(hw, 0, hd), at(-hw, 0, hd)],
        [[0, 0], [w / uvs, 0], [w / uvs, d / uvs], [0, d / uvs]], low);
    }
  }

  add(key, geometry, matrix, col = WHITE) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    const b = this.bucket(key);
    const p = g.attributes.position.array, n = g.attributes.normal.array, u = g.attributes.uv?.array;
    for (let i = 0; i < p.length / 3; i++) {
      b.p.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      b.n.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
      b.u.push(u ? u[i * 2] : 0, u ? u[i * 2 + 1] : 0);
      b.c.push(col[0], col[1], col[2]);
    }
    g.dispose();
  }

  build(materials, parent, { cast = true, receive = true } = {}) {
    for (const [key, b] of this.buckets) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
      g.computeBoundingSphere();
      const mat = materials[key];
      if (!mat) throw new Error(`missing material ${key}`);
      const m = new THREE.Mesh(g, mat);
      m.castShadow = cast && !mat.userData.noCast;
      m.receiveShadow = receive;
      m.matrixAutoUpdate = false;
      parent.add(m);
    }
    this.buckets.clear();
  }
}

const WHITE = [1, 1, 1];

export const rgb = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
