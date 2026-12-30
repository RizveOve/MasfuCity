// Fictionalised, compacted Mohammadpur. x = east, z = south, metres.
export const BOUNDS = { minX: -330, maxX: 300, minZ: -245, maxZ: 245 };
export const RIVER_X = -284;

const R = (name, bn, w, pts, kind = 'street') => ({ name, bn, w, pts, kind });

export const ROADS = [
  R('Beribadh', 'বেড়িবাঁধ', 11, [[-262, -240], [-268, -150], [-256, -70], [-270, 10], [-258, 100], [-266, 180], [-262, 240]], 'embank'),
  R('Ring Road', 'রিং রোড', 16, [[-265, -205], [-100, -205], [80, -200], [282, -200]], 'main'),
  R('Dhaka Uddan', 'ঢাকা উদ্যান', 8, [[-266, -130], [-60, -130]]),
  R('Uddan Lane', 'উদ্যান লেন', 6, [[-266, -75], [-150, -75]], 'lane'),
  R('Chand Uddan', 'চাঁদ উদ্যান', 8, [[-265, -20], [-60, -20]]),
  R('Salimullah Road', 'সলিমুল্লাহ রোড', 10, [[-264, 60], [280, 60]], 'main'),
  R('Iqbal Road', 'ইকবাল রোড', 8, [[-264, 150], [280, 150]]),
  R('Shahjahan Road', 'শাহজাহান রোড', 8, [[-150, -90], [220, -90]]),
  R('South Lane', 'দক্ষিণ গলি', 6, [[-150, 200], [220, 200]], 'lane'),
  R('Market Lane', 'বাজার গলি', 6, [[20, 5], [220, 5]], 'lane'),
  R('Garden Lane', 'বাগান গলি', 6, [[-210, -200], [-210, 60]], 'lane'),
  R('Uddan Cross', 'উদ্যান ক্রস', 6, [[-105, -130], [-105, -20]], 'lane'),
  R('Sat Masjid Road', 'সাত মসজিদ রোড', 9, [[-150, -205], [-150, 200]], 'main'),
  R('Babar Road', 'বাবর রোড', 7, [[-60, -205], [-60, 200]]),
  R('Tajmahal Road', 'তাজমহল রোড', 10, [[20, -202], [20, 200]], 'main'),
  R('School Lane', 'স্কুল গলি', 6, [[70, 60], [70, 150]], 'lane'),
  R('Nurjahan Road', 'নূরজাহান রোড', 10, [[120, -200], [120, 200]], 'main'),
  R('Town Hall Road', 'টাউন হল রোড', 9, [[220, -200], [220, 200]], 'main'),
  R('Krishi Lane', 'কৃষি গলি', 7, [[280, -200], [280, 150]]),
];

// Rectangles kept free of generated buildings: [cx, cz, width, depth].
export const ZONES = {
  townhall:  { rect: [170, 105, 70, 56], name: 'Town Hall Market', bn: 'টাউন হল বাজার' },
  krishi:    { rect: [250, -145, 44, 76], name: 'Krishi Market', bn: 'কৃষি মার্কেট' },
  mosque:    { rect: [-205, 176, 62, 34], name: 'Sat Gambuj Mosque', bn: 'সাত গম্বুজ মসজিদ' },
  school:    { rect: [70, -145, 74, 70], name: 'Milestone School', bn: 'মাইলস্টোন স্কুল' },
  cricket:   { rect: [-20, 105, 56, 62], name: 'Cricket Field', bn: 'খেলার মাঠ' },
  garage:    { rect: [-38, 39, 30, 24], name: "Uncle's Garage", bn: 'চাচার গ্যারেজ' },
  wedding:   { rect: [-183, 25, 36, 56], name: 'Wedding House', bn: 'বিয়ে বাড়ি' },
  supershop: { rect: [142, 38, 24, 20], name: 'Moyna Super Shop', bn: 'ময়না সুপার শপ' },
  biryani:   { rect: [191, 45, 26, 16], name: "Nanu's Kacchi Ghor", bn: 'নানুর কাচ্চি ঘর' },
  parkRoyce:   { rect: [170, 71, 14, 9], hidden: true },
  parkFerrari: { rect: [31, 30, 9, 12], hidden: true },
};

export const PLACES = {
  garage:    { x: -38, z: 50 },
  spawn:     { x: -33, z: 52, h: 0 },
  biryani:   { x: 191, z: 53.5 },
  delivery:  { x: 127, z: -150 },
  raceStart: { x: -262.8, z: -225 },
  krishiPart:{ x: 227, z: -145 },
  wedding:   { x: -157, z: 25 },
  kite:      { x: -30, z: 78 },
  floodHub:  { x: -155, z: -30 },
  shelter:   { x: 27, z: -145 },
  townhall:  { x: 170, z: 70 },
};

export const inRect = (x, z, r, pad = 0) =>
  Math.abs(x - r[0]) < r[2] / 2 + pad && Math.abs(z - r[1]) < r[3] / 2 + pad;

// Closest point on any road: {d, road, x, z, dx, dz}
export function nearestRoad(x, z) {
  let best = { d: Infinity };
  for (const road of ROADS) {
    const p = road.pts;
    for (let i = 0; i + 1 < p.length; i++) {
      const [ax, az] = p[i], [bx, bz] = p[i + 1];
      const vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz;
      let t = ((x - ax) * vx + (z - az) * vz) / L2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + vx * t, pz = az + vz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < best.d) {
        const L = Math.sqrt(L2);
        best = { d, road, x: px, z: pz, dx: vx / L, dz: vz / L };
      }
    }
  }
  return best;
}

// Intersect every road segment with every other to get a drivable graph.
export function buildGraph() {
  const segs = [];
  for (const road of ROADS) {
    for (let i = 0; i + 1 < road.pts.length; i++) {
      segs.push({ road, a: road.pts[i], b: road.pts[i + 1], cuts: [0, 1] });
    }
  }
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const s = segs[i], t = segs[j];
      const rx = s.b[0] - s.a[0], rz = s.b[1] - s.a[1];
      const qx = t.b[0] - t.a[0], qz = t.b[1] - t.a[1];
      const den = rx * qz - rz * qx;
      if (Math.abs(den) < 1e-6) continue;
      const u = ((t.a[0] - s.a[0]) * qz - (t.a[1] - s.a[1]) * qx) / den;
      const v = ((t.a[0] - s.a[0]) * rz - (t.a[1] - s.a[1]) * rx) / den;
      const eu = 6 / Math.hypot(rx, rz), ev = 6 / Math.hypot(qx, qz);
      if (u < -eu || u > 1 + eu || v < -ev || v > 1 + ev) continue;
      s.cuts.push(Math.min(1, Math.max(0, u)));
      t.cuts.push(Math.min(1, Math.max(0, v)));
    }
  }
  const nodes = [];
  const node = (x, z) => {
    let n = nodes.find((m) => Math.hypot(m.x - x, m.z - z) < 7);
    if (!n) nodes.push((n = { x, z, edges: [] }));
    return n;
  };
  const edges = [];
  for (const s of segs) {
    s.cuts.sort((a, b) => a - b);
    let prev = null;
    for (const c of s.cuts) {
      const n = node(s.a[0] + (s.b[0] - s.a[0]) * c, s.a[1] + (s.b[1] - s.a[1]) * c);
      if (prev && prev !== n) {
        const len = Math.hypot(n.x - prev.x, n.z - prev.z);
        if (!prev.edges.some((e) => e.a === n || e.b === n)) {
          const e = { a: prev, b: n, road: s.road, len };
          prev.edges.push(e); n.edges.push(e); edges.push(e);
        }
      }
      prev = n;
    }
  }
  return { nodes, edges };
}
