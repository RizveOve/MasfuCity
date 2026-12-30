import { HANDLING } from '../entities/vehicle.js';
import { ART_STYLES } from '../world/textures.js';
import { MISSIONS } from './missions.js';
import { bnDigits } from '../ui/hud.js';
import { resetSave } from '../core/save.js';

const PAINTS = ['#c4101c', '#e8761d', '#f2b705', '#0f7a4a', '#14909a', '#1d4fa8', '#7b3fa0', '#d4507f', '#10131a', '#e9e6dc'];
const RESTORE = [
  { cost: 150, name: 'Clear the junk and paint the walls' },
  { cost: 250, name: 'New blue tin roof' },
  { cost: 350, name: 'Signboard and tube lights' },
  { cost: 500, name: 'Car lift and tool wall (cheaper upgrades)' },
  { cost: 700, name: 'Rickshaw-art mural' },
];
const UPGRADE_COST = [100, 180, 280];
const PAINT_COST = 60;

export class Menu {
  constructor(game) {
    this.G = game;
    this.el = document.getElementById('menu');
    this.body = document.getElementById('menuBody');
    this.tab = 'missions';
    this.paintType = 'saloon';
    document.getElementById('menuClose').addEventListener('click', () => this.close());
    for (const b of this.el.querySelectorAll('[data-tab]')) b.addEventListener('click', () => this.open(b.dataset.tab));
    this.body.addEventListener('click', (e) => {
      const t = e.target.closest('[data-act]');
      if (t) this.act(t.dataset.act, t.dataset.arg);
    });
  }

  get isOpen() { return !this.el.classList.contains('hidden'); }

  open(tab = this.tab) {
    this.tab = tab;
    this.el.classList.remove('hidden');
    this.G.input.reset();
    for (const b of this.el.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === tab);
    this.render();
  }

  close() { this.el.classList.add('hidden'); this.G.persist(); }

  render() {
    const { G } = this, save = G.save;
    const btn = (act, arg, label, off) => `<button class="btn" data-act="${act}" data-arg="${arg}" ${off ? 'disabled' : ''}>${label}</button>`;
    const price = (n) => `৳${n}`;
    let h = `<div class="purse">৳ ${save.coins}</div>`;

    if (this.tab === 'missions') {
      h += MISSIONS.map((m, i) => `<div class="row"><span class="num" style="background:${m.color}">${bnDigits(i + 1)}</span>
        <div><b>${m.bn} · ${m.title}</b><small>${m.desc}${save.done[m.id] ? ` <em>✓ ${save.done[m.id]}× · best ৳${save.best[m.id]}</em>` : ''}</small></div>
        <span class="acts">${btn('waypoint', m.id, 'Guide me')}${btn('start', m.id, 'Start')}</span></div>`).join('');
      if (G.missions.active) h += `<div class="row center">${btn('abandon', '', `Give up “${G.missions.active.title}”`)}</div>`;
    } else if (this.tab === 'garage') {
      const stage = save.garage, next = RESTORE[stage];
      h += `<h3>Uncle’s garage · চাচার গ্যারেজ <small>restored ${stage}/5 · +${stage * 5}% mission pay</small></h3>
        <div class="row">${next ? `<div><b>${next.name}</b></div><span class="acts">${btn('restore', '', price(next.cost), save.coins < next.cost)}</span>` : '<div><b>The garage is fully restored. Uncle would be proud.</b></div>'}</div>`;
      h += `<h3>Workshop</h3><div class="chips">${Object.keys(HANDLING).map((k) => `<button class="chip ${k === this.paintType ? 'on' : ''}" data-act="pick" data-arg="${k}">${HANDLING[k].name}</button>`).join('')}</div>`;
      const k = this.paintType;
      for (const [stat, label] of [['speed', 'Engine / legs — faster'], ['handling', 'Tyres and brakes — grippier']]) {
        const lv = save.upgrades[`${k}:${stat}`] || 0;
        const cost = lv < 3 ? Math.round(UPGRADE_COST[lv] * (save.garage >= 4 ? 0.75 : 1)) : 0;
        h += `<div class="row"><div><b>${label}</b><small>${'★'.repeat(lv)}${'☆'.repeat(3 - lv)}</small></div><span class="acts">${lv < 3 ? btn('upgrade', stat, price(cost), save.coins < cost) : 'MAX'}</span></div>`;
      }
      h += `<div class="row"><div><b>Paint (৳${PAINT_COST})</b><div class="swatches">${PAINTS.map((c) => `<button class="swatch ${save.paint[k] === c ? 'on' : ''}" style="background:${c}" data-act="paint" data-arg="${c}" aria-label="paint ${c}"></button>`).join('')}</div></div></div>`;
      h += '<h3>Rickshaw art · রিকশা চিত্র</h3>';
      h += Object.entries(ART_STYLES).map(([id, a]) => {
        const owned = save.owned[`art:${id}`];
        return `<div class="row"><span class="num" style="background:${a.bg}">✿</span><div><b>${a.name}</b></div><span class="acts">${save.art === id ? 'On your rickshaw' : btn('art', id, owned ? 'Use' : price(a.price), !owned && save.coins < a.price)}</span></div>`;
      }).join('');
    } else if (this.tab === 'map') {
      h = '<canvas id="bigmap" width="900" height="680"></canvas><p class="hint">Tap anywhere on the map to set a marker.</p>';
    } else {
      const s = save.settings;
      const choice = (key, list) => list.map(([v, label]) => `<button class="chip ${String(s[key]) === String(v) ? 'on' : ''}" data-act="set" data-arg="${key}=${v}">${label}</button>`).join('');
      h = `<div class="row"><div><b>Sound</b></div><span class="acts">${choice('sound', [[true, 'On'], [false, 'Off']])}</span></div>
        <div class="row"><div><b>Music</b></div><span class="acts">${choice('music', [[true, 'On'], [false, 'Off']])}</span></div>
        <div class="row"><div><b>Weather</b></div><span class="acts">${choice('weather', [['auto', 'Auto'], ['clear', 'Dry'], ['monsoon', 'Monsoon']])}</span></div>
        <div class="row"><div><b>Graphics</b></div><span class="acts">${choice('quality', [['auto', 'Auto'], [0, 'Low'], [1, 'Med'], [2, 'High'], [3, 'Ultra']])}</span></div>
        <div class="row"><div><b>Time of day</b></div><span class="acts">${[[7, 'Morning'], [13, 'Noon'], [17.5, 'Evening'], [21, 'Night']].map(([v, l]) => btn('time', v, l)).join('')}</span></div>
        <div class="row"><div><b>Stuck or lost a vehicle?</b></div><span class="acts">${btn('home', '', 'Return to garage')}${btn('bring', '', 'Bring rickshaw here')}</span></div>
        <div class="row"><div><b>Start over</b><small>Erases coins and progress.</small></div><span class="acts">${btn('reset', '', this.confirmReset ? 'Tap again to erase' : 'Reset')}</span></div>
        <p class="hint">Add to Home Screen from Safari’s share menu for full screen.<br>Textures: Poly Haven (CC0). Font: Baloo Da 2 (OFL). Engine: Three.js (MIT).</p>`;
    }
    this.body.innerHTML = h;
    if (this.tab === 'map') this.bindMap();
  }

  bindMap() {
    const c = document.getElementById('bigmap');
    const marks = () => [...this.G.missions.marks(), ...(this.G.waypoint ? [{ ...this.G.waypoint, color: '#ffb000', label: '★' }] : [])];
    let view = this.G.minimap.full(c, this.G.focus, marks());
    c.addEventListener('click', (e) => {
      const r = c.getBoundingClientRect();
      const fit = Math.min(r.width / c.width, r.height / c.height);
      const x = (e.clientX - r.left - (r.width - c.width * fit) / 2) / fit;
      const y = (e.clientY - r.top - (r.height - c.height * fit) / 2) / fit;
      this.G.waypoint = view.toWorld(x, y);
      view = this.G.minimap.full(c, this.G.focus, marks());
    });
  }

  pay(cost) {
    if (this.G.save.coins < cost) return false;
    this.G.save.coins -= cost;
    this.G.audio.coin();
    return true;
  }

  act(act, arg) {
    const { G } = this, save = G.save;
    if (act === 'waypoint') {
      const m = MISSIONS.find((q) => q.id === arg);
      G.waypoint = { ...m.at };
      return this.close();
    }
    if (act === 'start') {
      const m = MISSIONS.find((q) => q.id === arg);
      this.close();
      G.teleport(m.at.x + 1.5, m.at.z + 1.5);
      return G.missions.start(arg);
    }
    if (act === 'abandon') { G.missions.cleanup(); return this.close(); }
    if (act === 'pick') this.paintType = arg;
    if (act === 'restore' && this.pay(RESTORE[save.garage].cost)) { save.garage++; G.city.setGarage(save.garage); }
    if (act === 'upgrade') {
      const key = `${this.paintType}:${arg}`, lv = save.upgrades[key] || 0;
      if (lv < 3 && this.pay(Math.round(UPGRADE_COST[lv] * (save.garage >= 4 ? 0.75 : 1)))) { save.upgrades[key] = lv + 1; G.refit(this.paintType); }
    }
    if (act === 'paint' && save.paint[this.paintType] !== arg && this.pay(PAINT_COST)) { save.paint[this.paintType] = arg; G.refit(this.paintType, true); }
    if (act === 'art') {
      const key = `art:${arg}`;
      if (save.owned[key] || this.pay(ART_STYLES[arg].price)) { save.owned[key] = true; save.art = arg; G.refit('rickshaw', true); }
    }
    if (act === 'set') {
      const [key, v] = arg.split('=');
      save.settings[key] = v === 'true' ? true : v === 'false' ? false : /^\d+$/.test(v) ? Number(v) : v;
      G.applySettings(key);
    }
    if (act === 'time') { save.hour = Number(arg); G.sky.envTimer = 0; }
    if (act === 'home') { G.goHome(); return this.close(); }
    if (act === 'bring') { G.bring('rickshaw'); return this.close(); }
    if (act === 'reset') {
      if (!this.confirmReset) this.confirmReset = true;
      else { resetSave(); G.persist = () => {}; location.reload(); return; }
    } else this.confirmReset = false;
    G.persist();
    this.render();
  }
}
