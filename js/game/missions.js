import * as THREE from 'three';
import { PLACES, ROADS } from '../world/map.js';
import { U } from '../world/materials.js';
import { canvas, tex, FONT } from '../world/textures.js';
import { Vehicle } from '../entities/vehicle.js';
import { dist2d, clamp } from '../core/util.js';
import { bnDigits } from '../ui/hud.js';

const FLOOD = { x0: -246, x1: -112, z0: -78, z1: 54, level: 0.42 };
const mmss = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

function badge(n, color) {
  const c = canvas(128, 128), g = c.getContext('2d');
  g.translate(64, 64);
  g.fillStyle = '#ffd23f';
  for (let i = 0; i < 12; i++) { g.rotate(Math.PI / 6); g.beginPath(); g.ellipse(0, -46, 12, 18, 0, 0, 7); g.fill(); }
  g.fillStyle = color; g.beginPath(); g.arc(0, 0, 44, 0, 7); g.fill();
  g.lineWidth = 6; g.strokeStyle = '#fff'; g.stroke();
  g.fillStyle = '#fff'; g.font = `800 60px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, 0, 5);
  return tex(c, { srgb: true, repeat: false });
}

function beacon(color) {
  const c = canvas(4, 128), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,0.8)');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 9, 24, 1, true),
    new THREE.MeshBasicMaterial({ map: tex(c, { repeat: false }), color, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  m.position.y = 4.5;
  const group = new THREE.Group();
  group.add(m);
  return group;
}

export const MISSIONS = [
  { id: 'biryani', title: 'Hot Kacchi', bn: 'গরম কাচ্চি', color: '#c8313f', at: PLACES.biryani, desc: 'Get Nanu’s kacchi biryani to Nurjahan Road before it cools. Bumps spill the heat.' },
  { id: 'race', title: 'Embankment Race', bn: 'বেড়িবাঁধ রেস', color: '#0f7a4a', at: PLACES.raceStart, desc: 'Race three CNGs down the Beribadh. A CNG will be waiting at the line.' },
  { id: 'generator', title: 'Lights for the Wedding', bn: 'বিয়ে বাড়ির আলো', color: '#d98a0b', at: PLACES.krishiPart, desc: 'Load-shedding! Collect the generator part at Krishi Market and rush it to the wedding.' },
  { id: 'kite', title: 'Runaway Kite', bn: 'ঘুড়ি', color: '#7b3fa0', at: PLACES.kite, desc: 'A kite has broken loose. Chase it and grab it when it dips low.' },
  { id: 'flood', title: 'Monsoon Rescue', bn: 'বন্যার দিনে', color: '#1f6fb2', at: PLACES.floodHub, desc: 'Chand Uddan is under water. Carry stranded neighbours to the school shelter.' },
];

export class Missions {
  constructor(game) {
    this.G = game;
    this.active = null;
    this.target = null;
    this.objects = [];
    this.rivals = [];
    this.floodLevel = 0;
    this.markers = MISSIONS.map((m, i) => {
      const g = beacon(m.color);
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: badge(bnDigits(i + 1), m.color), depthWrite: false }));
      s.position.y = 3.4; s.scale.set(1.7, 1.7, 1);
      g.add(s);
      g.position.set(m.at.x, 0, m.at.z);
      game.scene.add(g);
      return { group: g, sprite: s, mission: m };
    });
    this.goal = beacon('#ffb000');
    this.goal.visible = false;
    game.scene.add(this.goal);
  }

  depth(x, z) {
    return this.floodLevel > 0 && x > FLOOD.x0 && x < FLOOD.x1 && z > FLOOD.z0 && z < FLOOD.z1 ? this.floodLevel : 0;
  }

  marks() {
    return this.active ? [] : MISSIONS.map((m, i) => ({ x: m.at.x, z: m.at.z, color: m.color, label: bnDigits(i + 1) }));
  }

  nearStart(p) {
    if (this.active) return null;
    return MISSIONS.find((m) => dist2d(p.x, p.z, m.at.x, m.at.z) < 4.5) || null;
  }

  add(obj) { this.G.scene.add(obj); this.objects.push(obj); return obj; }
  person(o) { const p = this.G.crowd.add(o); (this.people ||= []).push(p); return p; }
  setTarget(x, z) { this.target = { x, z }; this.goal.position.set(x, 0, z); this.goal.visible = true; }

  start(id) {
    this.cleanup();
    const def = MISSIONS.find((m) => m.id === id);
    this.active = def;
    this.state = { time: 0 };
    for (const m of this.markers) m.group.visible = false;
    this.G.waypoint = null;
    this.G.hud.banner(def.bn, def.title);
    this[`${id}Start`]();
  }

  update(dt) {
    const t = performance.now() / 1000;
    const f = this.G.focus;
    for (const m of this.markers) m.sprite.visible = dist2d(f.x, f.z, m.mission.at.x, m.mission.at.z) > 7;
    this.markers.forEach((m, i) => { m.sprite.position.y = 3.4 + Math.sin(t * 2 + i) * 0.2; m.group.children[0].rotation.y = t; });
    this.goal.children[0].rotation.y = t * 1.5;
    if (!this.active) return;
    this.state.time += dt;
    this[`${this.active.id}Update`](dt);
  }

  win(coins, message) {
    const { G } = this;
    const id = this.active.id;
    const total = Math.round(coins * (1 + G.save.garage * 0.05));
    G.save.coins += total;
    G.save.done[id] = (G.save.done[id] || 0) + 1;
    G.save.best[id] = Math.max(G.save.best[id] || 0, total);
    G.audio.win();
    G.hud.banner(`+${total} টাকা`, message, 3.5);
    this.cleanup();
    G.persist();
  }

  fail(message) {
    this.G.audio.fail();
    this.G.hud.banner('আবার চেষ্টা করো', message, 3.2);
    this.cleanup();
  }

  cleanup() {
    const { G } = this;
    for (const o of this.objects) {
      o.removeFromParent();
      o.traverse((c) => { c.geometry?.dispose(); c.material?.map?.dispose(); c.material?.dispose(); });
    }
    this.objects = [];
    for (const p of this.people || []) G.crowd.remove(p);
    this.people = [];
    for (const v of this.rivals) v.holder.removeFromParent();
    this.rivals = [];
    this.floodLevel = 0;
    this.target = null;
    this.goal.visible = false;
    U.power.value = 1;
    G.weather.force = null;
    G.city.fairyBoost = 1;
    G.frozen = false;
    G.hud.objective(null);
    G.hud.meter(null);
    this.active = null;
    for (const m of this.markers) m.group.visible = true;
  }

  // ---- 1. biryani ----
  biryaniStart() {
    const s = this.state;
    s.heat = 100;
    s.lastImpact = 0;
    const deg = new THREE.Group();
    const pot = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10, 0, Math.PI * 2, 0.6, 2.4), new THREE.MeshStandardMaterial({ color: 0xb9b2a4, metalness: 0.9, roughness: 0.3 }));
    const cloth = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 8, 0, Math.PI * 2, 0, 1.4), new THREE.MeshStandardMaterial({ color: 0xb3122a, roughness: 0.9 }));
    cloth.position.y = 0.08;
    deg.add(pot, cloth);
    s.deg = this.add(deg);
    this.setTarget(PLACES.delivery.x, PLACES.delivery.z);
    this.G.hud.toast('The deg is hot — Nurjahan Road, hurry!');
  }

  biryaniUpdate(dt) {
    const { G, state: s } = this;
    const p = G.focus;
    const bump = G.impact || 0;
    s.heat -= dt * (1.15 + U.rain.value * 0.5) + (bump > 2.5 ? bump * 1.4 : 0);
    // carried on the back of whatever Masfu is using
    const back = G.current ? G.current.model.length / 2 - 0.3 : 0.36;
    s.deg.scale.setScalar(0.7);
    s.deg.position.set(p.x - Math.sin(p.h) * back, G.current ? Math.min(1.9, G.current.model.height + 0.1) : 0.95, p.z - Math.cos(p.h) * back);
    G.particles.steam(s.deg.position, (s.heat / 100) * 0.3);
    G.hud.objective('Hot Kacchi', 'Deliver to Nurjahan Road', '');
    G.hud.meter('Heat · গরম', clamp((s.heat - 25) / 75, 0, 1));
    if (s.heat <= 25) return this.fail('The kacchi went cold.');
    if (dist2d(p.x, p.z, this.target.x, this.target.z) < 6 && Math.abs(G.speed) < 3) {
      this.win(60 + s.heat * 1.8, `Delivered at ${Math.round(s.heat)}% heat`);
    }
  }

  // ---- 2. race ----
  raceStart() {
    const { G, state: s } = this;
    const pts = ROADS[0].pts;
    const route = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 14);
      for (let k = 0; k < n; k++) route.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
    }
    route.push(pts[pts.length - 1]);
    s.route = route.filter((q) => q[1] > -212 && q[1] < 232);
    const z0 = -222, x0 = s.route[0][0];
    const player = G.claim('cng', x0 + 2.8, z0, 0);
    G.enter(player);
    s.rivals = [['#a81c22', x0 - 1.6, 14.3], ['#1d4fa8', x0 + 0.4, 14.9], ['#d98a0b', x0 - 3.2, 15.4]].map(([color, x, top], i) => {
      const v = new Vehicle('cng', G.scene, x, z0 + (i === 2 ? -4 : 0.5), 0, { color });
      v.driven = true;
      this.rivals.push(v);
      return { v, top, next: 0, lane: x - x0, done: 0 };
    });
    s.next = 0; s.count = 3.99; s.clock = 0; s.place = 1;
    G.frozen = true;
  }

  raceUpdate(dt) {
    const { G, state: s } = this;
    const route = s.route, last = route.length - 1;
    if (s.count > 0) {
      const before = Math.ceil(s.count);
      s.count -= dt;
      const now = Math.ceil(s.count);
      if (now !== before) {
        G.hud.banner(now > 0 ? bnDigits(now) : 'চলো!', now > 0 ? 'Get ready' : 'GO!', 0.9);
        G.audio.tone(now > 0 ? 440 : 880, 0.25, { type: 'square', vol: 0.15 });
      }
      G.frozen = s.count > 0;
      this.setTarget(route[1][0], route[1][1]);
      return;
    }
    s.clock += dt;
    const advance = (pos, i) => {
      while (i < last && (dist2d(pos.x, pos.z, route[i][0], route[i][1]) < 11 || pos.z > route[i][1] + 3)) i++;
      return i;
    };
    if (!G.current || G.current.type !== 'cng') {
      G.hud.objective('Embankment Race', 'Get back in your CNG!', mmss(s.clock));
    } else {
      s.next = advance(G.current, s.next);
      G.hud.objective('Embankment Race', `Place ${s.place} of 4`, mmss(s.clock));
    }
    const progress = (pos) => pos.z;
    const me = G.focus.z;
    let ahead = 0;
    for (const r of s.rivals) {
      r.next = advance(r.v, r.next);
      const t = route[r.next];
      const gap = r.v.z - me;
      const limit = r.done ? 0 : r.top - clamp(gap * 0.07, -1.6, 2.6);    // rubber band
      const ctrl = r.v.chase([t[0] + r.lane, t[1]], limit);
      r.v.update(dt, ctrl, G.env);
      G.traffic.collide(r.v, r.v.offsets, r.v.radius);
      if (!r.done && r.v.z >= route[last][1] - 4) r.done = s.clock;
      if (r.done || progress(r.v) > me) ahead++;
      // don't drive through each other or the player
      for (const o of [G.current, ...s.rivals.map((q) => q.v)]) {
        if (!o || o === r.v) continue;
        const dx = r.v.x - o.x, dz = r.v.z - o.z, d = Math.hypot(dx, dz);
        if (d < 1.6 && d > 0.01) { r.v.x += (dx / d) * (1.6 - d) * 0.5; r.v.z += (dz / d) * (1.6 - d) * 0.5; o.x -= (dx / d) * (1.6 - d) * 0.5; o.z -= (dz / d) * (1.6 - d) * 0.5; }
      }
    }
    s.place = ahead + 1;
    this.setTarget(route[Math.min(last, s.next + 1)][0], route[Math.min(last, s.next + 1)][1]);
    G.hud.meter('Finish · শেষ', clamp((me - route[0][1]) / (route[last][1] - route[0][1]), 0, 1));
    if (G.current?.type === 'cng' && G.current.z >= route[last][1] - 4) {
      const prize = [220, 100, 40][s.place - 1];
      if (prize) this.win(prize, `Finished ${['1st', '2nd', '3rd'][s.place - 1]} in ${mmss(s.clock)}`);
      else this.fail('Last place. The other drivers are laughing.');
    } else if (s.clock > 120) this.fail('The race is long over.');
  }

  // ---- 3. generator ----
  generatorStart() {
    const { G, state: s } = this;
    G.weather.force = 'clear';
    G.save.hour = 19.6;
    U.power.value = 0;
    s.has = false;
    s.left = 160;
    G.city.fairyBoost = 0;
    this.setTarget(PLACES.krishiPart.x, PLACES.krishiPart.z);
    const part = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.6, 16), new THREE.MeshStandardMaterial({ color: 0xd98a0b, metalness: 0.6, roughness: 0.35, emissive: 0x663300 }));
    part.position.set(PLACES.krishiPart.x, 0.8, PLACES.krishiPart.z);
    s.part = this.add(part);
    G.hud.toast('বিদ্যুৎ চলে গেছে! The whole area has lost power.', 4);
  }

  generatorUpdate(dt) {
    const { G, state: s } = this;
    const p = G.focus;
    U.power.value = s.celebrate ? Math.min(1, U.power.value + dt) : 0;
    if (s.celebrate) {
      s.celebrate -= dt;
      if (s.celebrate <= 0) this.win(s.prize, 'The wedding is shining again!');
      return;
    }
    s.left -= dt;
    s.part.rotation.y += dt * 2;
    G.hud.objective('Lights for the Wedding', s.has ? 'Take the part to the wedding house' : 'Collect the part at Krishi Market', mmss(s.left));
    if (s.left <= 0) return this.fail('The guests went home in the dark.');
    if (!s.has && dist2d(p.x, p.z, PLACES.krishiPart.x, PLACES.krishiPart.z) < 4.5) {
      s.has = true;
      s.part.visible = false;
      G.audio.coin();
      G.hud.toast('Got the generator part!');
      this.setTarget(PLACES.wedding.x, PLACES.wedding.z);
    } else if (s.has && dist2d(p.x, p.z, PLACES.wedding.x, PLACES.wedding.z) < 6) {
      s.prize = 120 + s.left * 1.5;
      s.celebrate = 3.5;
      G.city.fairyBoost = 1.8;
      G.audio.win();
      this.goal.visible = false;
      G.hud.banner('আলো এসেছে!', 'The lights are back', 3);
    }
  }

  // ---- 4. kite ----
  kiteStart() {
    const s = this.state;
    s.path = [[-30, 66], [-58, 60], [-60, 12], [-60, -20], [-104, -22], [-105, -90], [-60, -90], [18, -90], [70, -90], [120, -70], [120, 4], [72, 6], [70, 60], [70, 126], [70, 146], [28, 150], [-10, 150]];
    s.i = 0; s.x = -30; s.z = 74; s.y = 6; s.rest = 2.5; s.left = 170;
    const kite = new THREE.Group();
    const c = canvas(128, 128), g = c.getContext('2d');
    const tri = (a, b, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(64, 64); g.lineTo(...a); g.lineTo(...b); g.fill(); };
    tri([64, 0], [128, 56], '#d4223a'); tri([128, 56], [64, 128], '#ffd23f'); tri([64, 128], [0, 56], '#1f6fb2'); tri([0, 56], [64, 0], '#1f9e6a');
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.7, 0, -0.55, 0.08, 0.08, 0, -0.7, 0, 0.55, 0.08, 0.08], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0.5, 1, 0, 0.56, 0.5, 0, 1, 0.56], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.computeVertexNormals();
    const t = tex(c, { srgb: true, repeat: false });
    kite.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25 })));
    s.tail = [];
    for (let i = 0; i < 9; i++) {
      const bow = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xff4f87 : 0xffd23f, side: THREE.DoubleSide }));
      s.tail.push(this.add(bow));
      bow.position.set(s.x, s.y - i * 0.2, s.z);
    }
    kite.scale.setScalar(1.6);
    s.kite = this.add(kite);
    this.G.hud.toast('Grab the kite when it dips low!');
  }

  kiteUpdate(dt) {
    const { G, state: s } = this;
    const p = G.focus;
    s.left -= dt;
    const d = dist2d(p.x, p.z, s.x, s.z);
    let speed = 0, height = 9;
    const end = s.i >= s.path.length;
    if (end) height = 2.1;                               // snagged for good
    else if (s.rest > 0) {                               // dips and waits, then slips away
      height = 2.2;
      if (d < 16) s.rest -= dt;
    } else {
      const [tx, tz] = s.path[s.i];
      const dx = tx - s.x, dz = tz - s.z, L = Math.hypot(dx, dz);
      speed = d < 11 ? 7.6 : d < 26 ? 5 : 1.2;
      const step = Math.min(L, speed * dt);
      if (L > 0.01) { s.x += (dx / L) * step; s.z += (dz / L) * step; }
      height = 4.5 + Math.sin(s.i * 1.7 + this.state.time) * 2.5 + (d < 10 ? 2 : 0);
      if (L < 0.6) {
        s.i++;
        if (s.i % 3 === 0) { s.rest = 3.2; G.hud.toast('It’s caught on a wire — quick!', 1.8); }
      }
    }
    s.y += (height - s.y) * Math.min(1, dt * 2);
    s.kite.position.set(s.x + Math.sin(s.time * 2.3) * 0.35, s.y + Math.sin(s.time * 3.1) * 0.2, s.z);
    s.kite.rotation.set(Math.sin(s.time * 1.7) * 0.25 - 0.3, s.time * 0.4, Math.sin(s.time * 2.7) * 0.35);
    let prev = s.kite.position;
    s.tail.forEach((b, i) => {
      b.position.x += (prev.x - b.position.x) * Math.min(1, dt * 12);
      b.position.z += (prev.z - b.position.z) * Math.min(1, dt * 12);
      b.position.y += (prev.y - (i ? 0.22 : 0.75) - b.position.y) * Math.min(1, dt * 12);
      b.rotation.y = s.time * 3 + i;
      prev = b.position;
    });
    this.setTarget(s.x, s.z);
    this.goal.visible = false;
    G.hud.objective('Runaway Kite', s.y < 3.3 ? 'It’s low — grab it!' : 'Keep up with the kite', mmss(s.left));
    if (d < 2.6 && s.y < 3.3) return this.win(100 + s.left, 'ভোকাট্টা! You caught it');
    if (s.left <= 0) this.fail('The kite sailed off over the river.');
  }

  // ---- 5. flood ----
  floodStart() {
    const { G, state: s } = this;
    G.weather.force = 'rain';
    G.weather.soak();
    s.level = 0.05;
    s.spots = [[-196, -20], [-228, -20], [-144.8, -52], [-205, 16], [-188, 57]];
    s.waiting = s.spots.map(([x, z]) => this.person({ x, z: z + (Math.abs(z + 20) < 1 ? 3.4 : 0), anim: 'wave' }));
    s.aboard = []; s.saved = 0; s.left = 260;
    const water = new THREE.Mesh(new THREE.PlaneGeometry(FLOOD.x1 - FLOOD.x0, FLOOD.z1 - FLOOD.z0),
      new THREE.MeshStandardMaterial({ color: 0x5a4724, roughness: 0.14, metalness: 0.1, envMapIntensity: 0.5, transparent: true, opacity: 0.86, normalMap: G.city.waterNormal.clone(), normalScale: new THREE.Vector2(0.28, 0.28), depthWrite: false }));
    water.material.normalMap.repeat.set(9, 9);
    water.rotation.x = -Math.PI / 2;
    water.position.set((FLOOD.x0 + FLOOD.x1) / 2, 0, (FLOOD.z0 + FLOOD.z1) / 2);
    s.water = this.add(water);
    G.claim('rickshaw', PLACES.floodHub.x + 2.6, PLACES.floodHub.z - 4, 0);
    G.hud.toast('A rickshaw rides high — it copes best with deep water.', 4.5);
  }

  floodUpdate(dt) {
    const { G, state: s } = this;
    s.left -= dt;
    s.level = Math.min(FLOOD.level, s.level + dt * 0.05);
    this.floodLevel = s.level;
    s.water.position.y = s.level;
    s.water.material.normalMap.offset.x += dt * 0.02;
    s.water.material.normalMap.offset.y += dt * 0.035;
    const p = G.focus;
    const seats = !G.current ? 0 : { rickshaw: 2, cng: 3, bike: 1, saloon: 3, royce: 3, ferrari: 1 }[G.current.type];
    const free = seats - s.aboard.length;
    if (G.current && free > 0 && Math.abs(G.speed) < 2) {
      const who = s.waiting.find((w) => dist2d(p.x, p.z, w.x, w.z) < 5);
      if (who) {
        s.waiting.splice(s.waiting.indexOf(who), 1);
        s.aboard.push(who);
        who.anim = 'sit';
        G.audio.coin();
        G.hud.toast(`ধন্যবাদ আপা! ${s.aboard.length}/${seats} aboard`, 1.8);
      }
    }
    // passengers ride along
    if (G.current) {
      const v = G.current, fx = Math.sin(v.h), fz = Math.cos(v.h);
      s.aboard.forEach((w, i) => {
        const back = v.type === 'bike' ? -0.55 : -0.55 - Math.floor(i / 2) * 0.55;
        const side = v.type === 'bike' ? 0 : (i % 2 ? -0.28 : 0.28);
        w.x = v.x + fx * back + fz * side;
        w.z = v.z + fz * back - fx * side;
        w.y = v.type === 'rickshaw' ? 0.42 : v.type === 'royce' || v.type === 'saloon' ? 0.55 : 0.32;
        w.h = v.h;
        w.visible = !['saloon', 'royce', 'ferrari'].includes(v.type);
      });
    }
    let nearest = null, nd = Infinity;
    for (const w of s.waiting) { const d = dist2d(p.x, p.z, w.x, w.z); if (d < nd) { nd = d; nearest = w; } }
    const deliver = s.aboard.length && (free <= 0 || !nearest || nd > 60);
    if (deliver) this.setTarget(PLACES.shelter.x, PLACES.shelter.z);
    else if (nearest) this.setTarget(nearest.x, nearest.z);
    if (s.aboard.length && dist2d(p.x, p.z, PLACES.shelter.x, PLACES.shelter.z) < 8 && Math.abs(G.speed) < 3) {
      s.saved += s.aboard.length;
      s.aboard.forEach((w, i) => { w.visible = true; w.y = 0; w.x = PLACES.shelter.x + 4 + i; w.z = PLACES.shelter.z + 3; w.anim = 'idle'; });
      s.aboard = [];
      G.audio.coin();
      G.hud.toast(`${s.saved} of 5 safe at the shelter`);
    }
    G.hud.objective('Monsoon Rescue', deliver ? 'To the school shelter' : G.current ? `Pick up neighbours (${s.saved}/5 safe)` : 'Get into a vehicle', mmss(s.left));
    G.hud.meter('Water · পানি', s.level / 0.6);
    if (s.saved >= 5) return this.win(200 + s.left, 'Everyone is safe and dry');
    if (s.left <= 0) {
      if (s.saved) this.win(s.saved * 40, `${s.saved} neighbours rescued`);
      else this.fail('The boats had to take over.');
    }
  }
}
