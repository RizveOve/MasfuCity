const $ = (id) => document.getElementById(id);
export const bnDigits = (n) => String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]);

export class Hud {
  constructor() {
    this.cache = {};
    this.toastTimer = 0;
    this.bannerTimer = 0;
  }

  set(id, value, prop = 'textContent') {
    const k = `${id}:${prop}`;
    if (this.cache[k] === value) return;
    this.cache[k] = value;
    $(id)[prop] = value;
  }

  show(id, on) { $(id).classList.toggle('hidden', !on); }

  coins(n) { this.set('coinsValue', String(n)); }

  objective(title, text, timer) {
    this.show('objective', !!title);
    if (!title) return;
    this.set('objTitle', title);
    this.set('objText', text);
    this.set('objTimer', timer ?? '');
  }

  meter(label, v) {
    this.show('meter', label !== null);
    if (label === null) return;
    this.set('meterLabel', label);
    $('meterFill').style.width = `${Math.round(v * 100)}%`;
  }

  arrow(rel, dist) {
    this.show('arrow', rel !== null);
    if (rel === null) return;
    $('arrowSvg').style.transform = `rotate(${(-rel * 180) / Math.PI}deg)`;
    this.set('arrowDist', `${Math.round(dist)} m`);
  }

  prompt(text) {
    this.show('prompt', !!text);
    if (text) this.set('prompt', text);
  }

  toast(text, secs = 2.8) {
    this.set('toast', text);
    this.show('toast', true);
    this.toastTimer = secs;
  }

  banner(title, sub = '', secs = 2.6) {
    this.cache['bannerTitle:textContent'] = null;
    this.set('bannerTitle', title);
    this.set('bannerSub', sub);
    this.show('banner', true);
    this.bannerTimer = secs;
  }

  mode(driving, speed, name) {
    this.set('useLabel', driving ? 'EXIT' : 'ENTER');
    this.set('gasLabel', driving ? 'GAS' : 'RUN');
    this.show('speed', driving);
    if (driving) { this.set('speedValue', String(Math.round(Math.abs(speed) * 3.6))); this.set('speedName', name); }
    document.querySelector('[data-btn=brake]').classList.toggle('faded', !driving);
  }

  update(dt) {
    if (this.toastTimer > 0 && (this.toastTimer -= dt) <= 0) this.show('toast', false);
    if (this.bannerTimer > 0 && (this.bannerTimer -= dt) <= 0) this.show('banner', false);
  }
}
