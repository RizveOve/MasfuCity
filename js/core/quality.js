// Quality tiers plus a frame-time governor that moves between them.
export const TIERS = [
  { name: 'Low',    ratio: 1.0,  shadow: 0,    ssao: false, bloom: false, msaa: 0, detail: 55,  draw: 260, traffic: 18, peds: 24, rain: 1200 },
  { name: 'Medium', ratio: 1.3,  shadow: 1024, ssao: false, bloom: true,  msaa: 2, detail: 80,  draw: 340, traffic: 26, peds: 40, rain: 2500 },
  { name: 'High',   ratio: 1.6,  shadow: 2048, ssao: false, bloom: true,  msaa: 4, detail: 110, draw: 420, traffic: 34, peds: 56, rain: 4000 },
  { name: 'Ultra',  ratio: 2.0,  shadow: 2048, ssao: true,  bloom: true,  msaa: 4, detail: 150, draw: 520, traffic: 40, peds: 70, rain: 6000 },
];

export const isPhone = () => Math.min(screen.width, screen.height) < 600;

export class Quality {
  constructor(setting, apply) {
    this.apply = apply;
    this.target = isPhone() ? 33.5 : 17.2;   // ms budget: 30 fps phone, 60 fps iPad
    this.samples = [];
    this.cool = 4;          // seconds before the first adjustment
    this.ceiling = 3;
    this.scale = 1;         // dynamic resolution on top of the tier
    this.set(setting);
  }

  set(setting) {
    this.auto = setting === 'auto';
    this.level = this.auto ? (isPhone() ? 1 : 2) : Number(setting);
    this.scale = 1;
    this.ceiling = 3;
    this.cool = 3;
    this.apply(this);
  }

  get tier() { return TIERS[this.level]; }
  get pixelRatio() { return Math.min(2, window.devicePixelRatio || 1, this.tier.ratio) * this.scale; }

  frame(ms) {
    if (!this.auto || ms > 250) return;    // ignore tab switches
    this.samples.push(ms);
    this.cool -= ms / 1000;
    if (this.samples.length < 90) return;
    const s = this.samples.sort((a, b) => a - b);
    const med = s[s.length >> 1];
    this.samples = [];
    if (this.cool > 0) return;
    if (med > this.target * 1.18) {
      if (this.scale > 0.75) this.scale -= 0.125;
      else if (this.level > 0) { this.ceiling = this.level - 1; this.level--; this.scale = 1; }
      else return;
      this.cool = 2;
      this.apply(this);
    } else if (med < this.target * 1.04) {
      // vsync hides headroom, so step up cautiously and never back above a tier that failed
      if (this.scale < 1) this.scale += 0.125;
      else if (this.level < this.ceiling) this.level++;
      else return;
      this.cool = 8;
      this.apply(this);
    }
  }
}
