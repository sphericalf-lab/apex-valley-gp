// Apex Valley GP — keyboard and mouse input. Keys drive the car (WASD or
// arrows, Space handbrake); holding the mouse button also drives (gas held,
// steering follows the pointer). Menu clicks are queued for main.js to read.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, down: false };
    this.clicks = [];
    this.pressed = new Set(); // one-shot keys, cleared by consumePress()
    this.canvas = canvas;

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!e.repeat) this.pressed.add(k);
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.down = false;
    });

    const toCanvas = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) * (canvas.width / rect.width),
        y: (e.clientY - rect.top) * (canvas.height / rect.height),
      };
    };
    canvas.addEventListener('mousemove', (e) => {
      const p = toCanvas(e);
      this.mouse.x = p.x;
      this.mouse.y = p.y;
    });
    canvas.addEventListener('mousedown', (e) => {
      const p = toCanvas(e);
      this.mouse.x = p.x;
      this.mouse.y = p.y;
      this.mouse.down = true;
      this.clicks.push({ x: p.x, y: p.y });
    });
    window.addEventListener('mouseup', () => { this.mouse.down = false; });
  }

  /** True once per physical press of `key` (lowercase, e.g. 'p', 'enter'). */
  consumePress(key) {
    if (this.pressed.has(key)) {
      this.pressed.delete(key);
      return true;
    }
    return false;
  }

  /** Take the next queued menu click, or null. */
  takeClick() {
    return this.clicks.length > 0 ? this.clicks.shift() : null;
  }

  /** Current driving input from keyboard, or mouse while the button is held. */
  driveInput() {
    const k = this.keys;
    const gas = k.has('w') || k.has('arrowup') ? 1 : 0;
    const brake = k.has('s') || k.has('arrowdown') ? 1 : 0;
    let steer = 0;
    if (k.has('a') || k.has('arrowleft')) steer -= 1;
    if (k.has('d') || k.has('arrowright')) steer += 1;
    const handbrake = k.has(' ');
    if (this.mouse.down) {
      const centreX = this.canvas.width / 2;
      const mouseSteer = Math.max(-1, Math.min(1, (this.mouse.x - centreX) / 260));
      return { gas: 1, brake, steer: steer !== 0 ? steer : mouseSteer, handbrake };
    }
    return { gas, brake, steer, handbrake };
  }
}
