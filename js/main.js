import * as THREE from 'three';
import { save, loadSave, persist } from './core/save.js';
import { Quality } from './core/quality.js';
import { Input } from './core/input.js';
import { GameAudio } from './core/audio.js';
import { Pipeline } from './core/render.js';
import { clamp, damp, angleDiff, dist2d } from './core/util.js';
import { loadImages, setAnisotropy, radialTexture } from './world/textures.js';
import { makeMaterials, updateMaterials, U } from './world/materials.js';
import { PLACES, ZONES, inRect } from './world/map.js';
import { Colliders } from './world/colliders.js';
import { City } from './world/city.js';
import { Sky } from './world/sky.js';
import { Weather } from './world/weather.js';
import { Vehicle, HANDLING } from './entities/vehicle.js';
import { vehicleMats } from './entities/models.js';
import { Masfu } from './entities/masfu.js';
import { Crowd } from './entities/crowd.js';
import { Traffic } from './entities/traffic.js';
import { Cricket } from './entities/cricket.js';
import { Particles, Lights } from './entities/effects.js';
import { Missions } from './game/missions.js';
import { Menu } from './game/menu.js';
import { Hud } from './ui/hud.js';
import { Minimap } from './ui/minimap.js';

const $ = (id) => document.getElementById(id);
const PARKING = {
  rickshaw: [-46, 46, 0], bike: [-42, 45, 0], cng: [-30.5, 45, 0], saloon: [-36, 37, 0],
  royce: [170, 71, Math.PI / 2], ferrari: [30.5, 30, 0],
};
const nextFrame = () => new Promise((r) => setTimeout(r, 16));

async function boot() {
  loadSave();
  const progress = (f, text) => { $('loadFill').style.width = `${Math.round(f * 100)}%`; if (text) $('loadText').textContent = text; };
  progress(0.02, 'Mixing paint…');
  await loadImages((f) => progress(f * 0.4, 'Mixing paint…'));

  const canvasEl = $('view');
  const renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: false, powerPreference: 'high-performance', stencil: false });
  if (!renderer.capabilities.isWebGL2) throw new Error('This device does not support WebGL 2.');
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  setAnisotropy(renderer.capabilities.getMaxAnisotropy());
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 1200);
  scene.add(camera);

  const G = { scene, camera, renderer, save, persist, waypoint: null, frozen: false, speed: 0, impact: 0 };
  G.audio = new GameAudio();
  G.input = new Input();
  G.hud = new Hud();
  progress(0.45, 'Plastering walls…');
  await nextFrame();
  const M = makeMaterials();
  G.colliders = new Colliders();
  G.city = new City(scene, M, G.colliders);
  let step = 0;
  for (const label of G.city.build()) {
    progress(0.55 + Math.min(0.35, (step += 0.045)), `${label}…`);
    await nextFrame();
  }
  G.city.setGarage(save.garage);

  G.sky = new Sky(renderer, scene);
  G.weather = new Weather(scene, G.audio);
  G.weather.mode = save.settings.weather;
  G.crowd = new Crowd(scene);
  for (const p of G.city.out.people) G.crowd.add(p);
  G.crowd.spawnWalkers(60);
  G.cricket = new Cricket(scene, G.crowd, G.audio);
  G.traffic = new Traffic(scene, G.audio);
  G.particles = new Particles(scene);
  G.lights = new Lights(scene);
  G.masfu = new Masfu(scene);

  // ---- vehicles Masfu owns ----
  const optsFor = (type) => ({ color: save.paint[type], art: save.art, upgrades: { speed: save.upgrades[`${type}:speed`] || 0, handling: save.upgrades[`${type}:handling`] || 0 } });
  G.vehicles = Object.entries(PARKING).map(([type, [x, z, h]]) => new Vehicle(type, scene, x, z, h, optsFor(type)));
  G.current = null;
  G.refit = (type, rebuild) => {
    for (const v of G.vehicles.filter((q) => q.type === type)) {
      const o = optsFor(type);
      v.upgrades = o.upgrades;
      if (rebuild) v.build(o.color, o.art);
    }
  };

  const spawn = save.pos || PLACES.spawn;
  G.masfu.x = spawn.x; G.masfu.z = spawn.z; G.masfu.h = spawn.h || 0;
  G.focus = G.masfu;
  G.env = { colliders: G.colliders, wet: 0, water: (x, z) => (G.missions ? G.missions.depth(x, z) : 0) };

  G.enter = (v) => {
    G.current = v;
    v.driven = true;
    G.camYaw = v.h;
    G.audio.tone(180, 0.12, { type: 'square', vol: 0.1 });
  };
  G.exit = () => {
    const v = G.current;
    if (!v) return;
    const p = v.exitPoint(G.colliders);
    v.driven = false;
    G.current = null;
    Object.assign(G.masfu, { x: p.x, z: p.z, h: v.h, speed: 0 });
    G.masfu.visible = true;
    G.audio.engine(null);
  };
  // Bring one of Masfu's vehicles to a spot (missions and the menu).
  G.claim = (type, x, z, h) => {
    const v = G.vehicles.find((q) => q.type === type);
    if (G.current && G.current !== v) G.exit();
    Object.assign(v, { x, z, h, vx: 0, vz: 0, speed: 0 });
    v.sync(0);
    return v;
  };
  G.teleport = (x, z) => {
    if (G.current) { Object.assign(G.current, { x, z, vx: 0, vz: 0, speed: 0 }); G.current.sync(0); }
    else { G.masfu.x = x; G.masfu.z = z; }
    G.camSnap = true;
  };
  G.goHome = () => {
    G.missions.cleanup();
    G.exit();
    G.teleport(PLACES.spawn.x, PLACES.spawn.z);
    for (const v of G.vehicles) { const [x, z, h] = PARKING[v.type]; G.claim(v.type, x, z, h); }
  };
  G.bring = (type) => {
    G.exit();
    const m = G.masfu;
    let x = m.x + Math.cos(m.h) * 2.2, z = m.z - Math.sin(m.h) * 2.2;
    if (G.colliders.blocked(x, z, 0.8)) { x = m.x - Math.cos(m.h) * 2.2; z = m.z + Math.sin(m.h) * 2.2; }
    G.claim(type, x, z, m.h);
    G.hud.toast(`${HANDLING[type].name} is beside you`);
  };

  G.missions = new Missions(G);
  G.minimap = new Minimap($('minimap'), G.city.buildings);
  G.menu = new Menu(G);
  G.audio.batNear = (x, z) => { if (dist2d(G.focus.x, G.focus.z, x, z) < 45) G.audio.bat(); };

  // ---- display ----
  const pipeline = new Pipeline(renderer);
  let tier;
  const resize = () => {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    const pr = G.quality.pixelRatio;
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h > 1.9 ? 56 : 62;
    camera.updateProjectionMatrix();
    pipeline.configure(Math.round(w * pr), Math.round(h * pr), tier);
  };
  G.quality = new Quality(save.settings.quality, (q) => {
    tier = q.tier;
    G.quality = q;
    G.sky.setShadow(tier.shadow);
    G.traffic.count = tier.traffic;
    resize();
  });
  let resizeTimer;
  const onResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 150); };
  addEventListener('resize', onResize);
  addEventListener('orientationchange', onResize);
  canvasEl.addEventListener('webglcontextlost', (e) => { e.preventDefault(); persist(); });
  canvasEl.addEventListener('webglcontextrestored', () => location.reload());

  G.applySettings = (key) => {
    const s = save.settings;
    G.audio.setEnabled(s.sound, s.music);
    G.weather.mode = s.weather;
    if (key === 'weather') { G.weather.auto = 0; G.weather.timer = 200; }
    if (key === 'quality') G.quality.set(s.quality);
  };
  G.audio.sound = save.settings.sound;
  G.audio.music = save.settings.music;

  // ---- camera ----
  G.camYaw = spawn.h || 0;
  let camPitch = 0.3, lookIdle = 9;
  const camPos = new THREE.Vector3(), camAim = new THREE.Vector3();
  const updateCamera = (dt) => {
    const look = G.input.look;
    if (look.dx || look.dy) {
      G.camYaw -= look.dx * 0.0062;
      camPitch = clamp(camPitch + look.dy * 0.004, -0.06, 1.15);
      lookIdle = 0;
    } else lookIdle += dt;
    const v = G.current, p = G.focus;
    if (v && lookIdle > 1.6 && Math.abs(v.speed) > 1) {
      G.camYaw += angleDiff(G.camYaw, v.speed >= -0.5 ? v.h : v.h + Math.PI) * Math.min(1, dt * 2.6);
      camPitch = damp(camPitch, 0.24, 1.2, dt);
    }
    const dist = v ? v.model.length * 1.15 + 3.6 + Math.abs(v.speed) * 0.05 : 4.6;
    const head = v ? v.model.height * 0.75 + 0.5 : 1.5;
    camAim.set(p.x, head, p.z);
    const dx = -Math.sin(G.camYaw) * Math.cos(camPitch), dz = -Math.cos(G.camYaw) * Math.cos(camPitch), dy = Math.sin(camPitch);
    let free = dist;
    for (let d = 0.6; d <= dist; d += 0.35) {
      const x = p.x + dx * d, z = p.z + dz * d;
      if (G.colliders.heightAt(x, z) > head + dy * d) { free = Math.max(1.2, d - 0.4); break; }
    }
    G.camDist = G.camDist === undefined || free < G.camDist ? free : damp(G.camDist, free, 3, dt);
    camPos.set(p.x + dx * G.camDist, head + dy * G.camDist + (1 - G.camDist / dist) * 1.2, p.z + dz * G.camDist);
    camPos.y = Math.max(0.5, camPos.y);
    if (G.camSnap) { camera.position.copy(camPos); G.camSnap = false; }
    else camera.position.lerp(camPos, 1 - Math.exp(-18 * dt));
    camera.lookAt(camAim.x, camAim.y - (v ? 0.2 : 0.1), camAim.z);
  };
  G.camSnap = true;

  // ---- interactions ----
  let promptAction = null;
  $('prompt').addEventListener('pointerdown', (e) => { e.preventDefault(); promptAction?.(); });
  $('menuBtn').addEventListener('click', () => G.menu.open('missions'));
  $('mapbox').addEventListener('click', () => G.menu.open('map'));
  addEventListener('keydown', (e) => { if (e.code === 'KeyF') promptAction?.(); });

  const nearestVehicle = () => {
    let best = null, bd = Infinity;
    for (const v of G.vehicles) {
      const d = dist2d(G.masfu.x, G.masfu.z, v.x, v.z) - v.model.length / 2;
      if (d < 1.7 && d < bd) { bd = d; best = v; }
    }
    return best;
  };

  const interactions = () => {
    const input = G.input;
    if (input.pressed.has('use')) {
      if (G.current) {
        if (Math.abs(G.current.speed) < 4) G.exit(); else G.hud.toast('Slow down to get out', 1.2);
      } else {
        const v = nearestVehicle();
        if (v) G.enter(v); else G.hud.toast('No vehicle close by', 1.2);
      }
    }
    if (input.pressed.has('horn')) G.audio.horn(G.current ? G.current.type : 'rickshaw');
    if (input.pressed.has('menu')) G.menu.open();

    let text = null;
    promptAction = null;
    const slow = !G.current || Math.abs(G.current.speed) < 3;
    const start = G.missions.nearStart(G.focus);
    if (start && slow) { text = `▶ ${start.bn} · ${start.title}`; promptAction = () => G.missions.start(start.id); }
    else if (slow && inRect(G.focus.x, G.focus.z, ZONES.garage.rect, 1)) { text = '🔧 গ্যারেজ · Open garage'; promptAction = () => G.menu.open('garage'); }
    G.hud.prompt(text);
  };

  // ---- one simulation step ----
  const threats = [];
  const step_ = (dt) => {
    const input = G.input.state();
    G.env.wet = U.wet.value;
    G.impact = 0;
    const m = G.masfu;
    for (const v of G.vehicles) {
      if (v === G.current) continue;
      if (Math.hypot(v.vx, v.vz) > 0.05) v.update(dt, IDLE, G.env);
    }
    if (G.current) {
      const v = G.current;
      // stick steers; gas and brake are buttons (or arrow keys)
      const ctrl = G.frozen ? IDLE : { steer: input.x, gas: input.gas, brake: input.brake };
      v.update(dt, ctrl, G.env);
      let hit = v.impact;
      hit = Math.max(hit, G.traffic.collide(v, v.offsets, v.radius));
      const fx = Math.sin(v.h), fz = Math.cos(v.h);
      for (const o of G.vehicles) {
        if (o === v || Math.abs(o.x - v.x) > 8 || Math.abs(o.z - v.z) > 8) continue;
        for (const a of v.offsets) for (const b of o.offsets) {
          const dx = v.x + fx * a - (o.x + Math.sin(o.h) * b), dz = v.z + fz * a - (o.z + Math.cos(o.h) * b);
          const d = Math.hypot(dx, dz), min = v.radius + o.radius;
          if (d >= min || d < 1e-3) continue;
          v.x += (dx / d) * (min - d) * 0.7; v.z += (dz / d) * (min - d) * 0.7;
          o.x -= (dx / d) * (min - d) * 0.3; o.z -= (dz / d) * (min - d) * 0.3;
          o.sync(0);
          v.bounce(dx / d, dz / d);
          hit = Math.max(hit, v.impact);
        }
      }
      if (hit > 2.5 && performance.now() - (G.lastThud || 0) > 250) {
        G.lastThud = performance.now();
        G.impact = hit;
        G.audio.thud(hit);
      }
      v.sync(0);
      G.speed = v.speed;
      m.ride(dt, v);
      G.audio.engine(v.type === 'rickshaw' ? null : v.type, clamp(Math.abs(v.speed) / v.spec.max, 0, 1), ctrl.gas ? 1 : 0);
      if (v.type === 'rickshaw' && ctrl.gas && Math.sin(v.pedal * 2) > 0.995) G.audio.tone(90, 0.05, { type: 'triangle', vol: 0.05 });
    } else {
      const sin = Math.sin(G.camYaw), cos = Math.cos(G.camYaw);
      const move = G.frozen ? { x: 0, z: 0 } : { x: sin * input.y - cos * input.x, z: cos * input.y + sin * input.x };
      m.walk(dt, move, input.run, G.colliders, G.env.water(m.x, m.z));
      G.traffic.collide(m, [0], 0.32);
      for (const v of G.vehicles) {
        const fx = Math.sin(v.h), fz = Math.cos(v.h);
        for (const off of v.offsets) {
          const dx = m.x - v.x - fx * off, dz = m.z - v.z - fz * off, d = Math.hypot(dx, dz), min = v.radius + 0.26;
          if (d < min && d > 1e-3) { m.x += (dx / d) * (min - d); m.z += (dz / d) * (min - d); }
        }
      }
      m.visible = true;
      m.place();
      G.speed = m.speed;
      G.audio.engine(null);
    }
  };

  // ---- frame ----
  let last = performance.now(), saveTimer = 3, mapTimer = 0, splashTimer = 0;
  const tick = (now) => {
    const raw = now - last;
    last = now;
    const dt = Math.min(raw / 1000, 1 / 20);
    const portrait = innerHeight > innerWidth && matchMedia('(pointer: coarse)').matches;
    if (document.hidden || portrait) return;
    const paused = G.menu.isOpen;
    if (!paused) {
      G.quality.frame(raw);
      U.time.value += dt;
      save.hour = (save.hour + dt / 30) % 24;           // a full day every 12 minutes
      G.focus = G.current || G.masfu;
      interactions();
      const n = dt > 1 / 40 ? 2 : 1;
      let impact = 0;
      for (let i = 0; i < n; i++) { step_(dt / n); impact = Math.max(impact, G.impact); }
      G.impact = impact;
      G.focus = G.current || G.masfu;
      const f = G.focus;

      threats.length = 0;
      if (G.current) threats.push(G.current);
      for (const a of G.traffic.agents.slice(0, G.traffic.count)) if (a.speed > 2.5 && Math.abs(a.x - f.x) < 60 && Math.abs(a.z - f.z) < 60) threats.push(a);
      const obstacles = [...G.vehicles.map((v) => ({ x: v.x, z: v.z, r: v.radius + 0.3 })), ...G.missions.rivals.map((v) => ({ x: v.x, z: v.z, r: 1 }))];
      if (!G.current) obstacles.push({ x: f.x, z: f.z, r: 0.4 });
      G.traffic.update(dt, f, obstacles, G.env.water);
      G.cricket.update(dt);
      G.crowd.update(dt, f, tier.peds, threats);
      G.missions.update(dt);
      updateCamera(dt);
      G.weather.update(dt, tier);
      G.audio.ambience(G.weather.intensity, G.missions.floodLevel);

      // wheels throwing up water
      splashTimer -= dt;
      if (G.current && Math.abs(G.current.speed) > 4 && splashTimer <= 0) {
        const depth = G.env.water(f.x, f.z);
        if (depth > 0.05 || U.wet.value > 0.6) {
          splashTimer = 0.06;
          G.particles.splash(G.current, depth);
          if (depth > 0.1 && Math.random() < 0.08) G.audio.splash();
        }
      }
      for (const s of G.city.out.steam) if (Math.random() < dt * 4 && Math.abs(s.x - f.x) < 35 && Math.abs(s.z - f.z) < 35) G.particles.steam(s, 1);
      G.particles.update(dt);

      // ---- HUD ----
      G.hud.coins(save.coins);
      G.hud.mode(!!G.current, G.speed, G.current?.spec.name);
      const goal = G.missions.target || G.waypoint;
      if (goal) {
        const d = dist2d(f.x, f.z, goal.x, goal.z);
        if (!G.missions.target && d < 5) G.waypoint = null;
        G.hud.arrow(angleDiff(G.camYaw, Math.atan2(goal.x - f.x, goal.z - f.z)), d);
      } else G.hud.arrow(null);
      mapTimer -= dt;
      if (mapTimer <= 0) { mapTimer = 1 / 20; G.minimap.draw(f, goal, G.missions.marks()); }
      G.hud.update(dt);

      saveTimer -= dt;
      if (saveTimer <= 0) {
        saveTimer = 4;
        // never save a position inside a mission: rooftops and water are no place to wake up
        if (!G.missions.active) save.pos = { x: +G.masfu.x.toFixed(1), z: +G.masfu.z.toFixed(1), h: +G.masfu.h.toFixed(2) };
        persist();
      }
    }

    const flash = G.weather.flash > 0 && Math.random() > 0.4 ? G.weather.flash : 0;
    G.sky.update(dt, save.hour, G.focus, G.weather.intensity, flash * 0.8);
    updateMaterials(M);
    const night = U.night.value;
    const VM = vehicleMats();
    VM.head.emissiveIntensity = 0.1 + night * 4;
    VM.tail.emissiveIntensity = 0.15 + night * 2.2 + (G.current && G.input.state().brake ? 2 : 0);
    G.lights.update(G.current, G.traffic, night, U.wet.value, G.masfu);
    for (const v of G.vehicles) v.holder.visible = v === G.current || dist2d(v.x, v.z, G.focus.x, G.focus.z) < 90;
    G.city.update(dt, camera, tier);
    pipeline.render(scene, camera, G.sky.exposure, U.wet.value);
    G.input.endFrame();
  };

  addEventListener('pagehide', persist);
  document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); else last = performance.now(); });

  progress(0.95, 'Warming up engines…');
  updateCamera(0.016);
  G.traffic.update(0.016, G.focus, [], G.env.water);
  G.crowd.update(0.016, G.focus, tier.peds, []);
  tick(performance.now());
  await nextFrame();
  progress(1, 'Ready');
  $('loadText').textContent = 'Left thumb steers · right thumb drives · drag to look';
  const play = $('playBtn');
  play.classList.remove('hidden');
  play.addEventListener('click', () => {
    G.audio.start();
    $('loading').classList.add('hidden');
    $('hud').classList.remove('hidden');
    G.hud.banner('মোহাম্মদপুর', 'Welcome home, Masfu', 3);
    last = performance.now();
  }, { once: true });
  // iOS suspends audio after interruptions; any touch wakes it
  addEventListener('pointerdown', () => G.audio.ctx?.state === 'suspended' && G.audio.ctx.resume());
  renderer.setAnimationLoop((now) => {
    if (!$('loading').classList.contains('hidden')) { last = now; return; }
    tick(now);
  });
  window.__game = G;
}

const IDLE = { steer: 0, gas: false, brake: false };

boot().catch((err) => {
  console.error(err);
  $('loadText').textContent = `Could not start: ${err.message}`;
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
