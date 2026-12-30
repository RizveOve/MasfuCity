import { clamp } from './util.js';

// Touch: left thumb is a floating stick, right thumb has buttons, anywhere else drags the camera.
// Keyboard is supported for desktop testing.
export class Input {
  constructor() {
    this.stick = { x: 0, y: 0 };
    this.buttons = { gas: false, brake: false, horn: false };
    this.pressed = new Set();         // one-shot presses, cleared every frame
    this.look = { dx: 0, dy: 0 };
    this.keys = new Set();
    this.pointers = new Map();

    const zone = document.getElementById('touch');
    const base = document.getElementById('stick');
    const knob = document.getElementById('knob');
    this.base = base; this.knob = knob;

    zone.addEventListener('pointerdown', (e) => {
      const left = e.clientX < innerWidth * 0.42 && e.clientY > innerHeight * 0.3;
      const hasStick = [...this.pointers.values()].some((p) => p.kind === 'stick');
      const kind = left && !hasStick ? 'stick' : 'look';
      this.pointers.set(e.pointerId, { kind, x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY });
      zone.setPointerCapture?.(e.pointerId);
      if (kind === 'stick') {
        base.style.left = `${e.clientX}px`;
        base.style.top = `${e.clientY}px`;
        base.classList.add('held');
      }
    });
    zone.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      if (p.kind === 'stick') {
        const R = 62;
        let dx = e.clientX - p.ox, dy = e.clientY - p.oy;
        const len = Math.hypot(dx, dy);
        if (len > R) { dx *= R / len; dy *= R / len; }
        this.stick.x = dx / R; this.stick.y = -dy / R;
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
      } else {
        this.look.dx += e.clientX - p.x;
        this.look.dy += e.clientY - p.y;
      }
      p.x = e.clientX; p.y = e.clientY;
    });
    const end = (e) => {
      const p = this.pointers.get(e.pointerId);
      if (p?.kind === 'stick') this.releaseStick();
      this.pointers.delete(e.pointerId);
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);

    for (const el of document.querySelectorAll('[data-btn]')) {
      const name = el.dataset.btn;
      const down = (e) => {
        e.preventDefault(); e.stopPropagation();
        el.setPointerCapture?.(e.pointerId);
        el.classList.add('held');
        this.buttons[name] = true;
        this.pressed.add(name);
      };
      const up = () => { el.classList.remove('held'); this.buttons[name] = false; };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('lostpointercapture', up);
    }

    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyE' || e.code === 'Enter') this.pressed.add('use');
      if (e.code === 'KeyH') this.pressed.add('horn');
      if (e.code === 'Space') this.pressed.add('brake');
      if (e.code === 'Escape') this.pressed.add('menu');
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.reset());
    document.addEventListener('visibilitychange', () => this.reset());

    // Stop Safari from zooming, scrolling or showing the callout menu.
    const stop = (e) => e.preventDefault();
    for (const type of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick', 'contextmenu']) {
      document.addEventListener(type, stop, { passive: false });
    }
    document.addEventListener('touchmove', (e) => {
      if (!e.target.closest?.('.scroll')) e.preventDefault();
    }, { passive: false });
    addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  }

  releaseStick() {
    this.stick.x = this.stick.y = 0;
    this.knob.style.transform = '';
    this.base.classList.remove('held');
    this.base.style.left = this.base.style.top = '';
  }

  reset() {
    this.keys.clear();
    this.pointers.clear();
    this.releaseStick();
    for (const k in this.buttons) this.buttons[k] = false;
  }

  state() {
    const k = (a, b) => this.keys.has(a) || this.keys.has(b);
    let x = this.stick.x, y = this.stick.y;
    if (k('KeyA', 'ArrowLeft')) x -= 1;
    if (k('KeyD', 'ArrowRight')) x += 1;
    if (k('KeyW', 'ArrowUp')) y += 1;
    if (k('KeyS', 'ArrowDown')) y -= 1;
    return {
      x: clamp(x, -1, 1),
      y: clamp(y, -1, 1),
      gas: this.buttons.gas || k('KeyW', 'ArrowUp'),
      brake: this.buttons.brake || k('KeyS', 'ArrowDown') || this.keys.has('Space'),
      run: this.buttons.gas || k('ShiftLeft', 'ShiftRight'),
      horn: this.buttons.horn || this.keys.has('KeyH'),
    };
  }

  endFrame() {
    this.pressed.clear();
    this.look.dx = this.look.dy = 0;
  }
}
