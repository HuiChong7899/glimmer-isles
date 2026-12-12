// Unified input: keyboard, mouse, multi-touch (floating joystick + buttons + camera swipe) and gamepad.
// Gameplay code reads `input.state` once per frame and calls `input.endFrame()` afterwards.

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'jump', ShiftLeft: 'sprint', ShiftRight: 'sprint',
  KeyJ: 'action', KeyF: 'action', KeyE: 'action',
  KeyK: 'crouch', KeyC: 'crouch', ControlLeft: 'crouch', KeyX: 'crouch',
  KeyQ: 'camL', KeyZ: 'camL', KeyR: 'camReset', KeyV: 'camR',
  Escape: 'pause', KeyP: 'pause',
};

export class Input {
  constructor(touchLayer, ui) {
    this.ui = ui;
    this.keys = new Set();
    this.pressed = new Set();     // edge-triggered this frame
    this.touchBtn = { jump: false, action: false, crouch: false };
    this.stick = { x: 0, y: 0, active: false };
    this.camDX = 0; this.camDY = 0; this.zoom = 0;
    this.pointers = new Map();
    this.settings = { stickSens: 1, camSens: 1, invertY: false };
    this.enabled = true;
    this.isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.lastPad = {};

    addEventListener('keydown', e => {
      const a = KEYMAP[e.code];
      if (!a) return;
      if (!this.keys.has(a)) this.pressed.add(a);
      this.keys.add(a);
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    });
    addEventListener('keyup', e => { const a = KEYMAP[e.code]; if (a) this.keys.delete(a); });
    addEventListener('blur', () => { this.keys.clear(); this.releaseAllTouches(); });

    this.layer = touchLayer;
    // the pause button lives in the HUD (above the touch layer), so it needs its own listener
    ui.buttons.pause.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); this.pressed.add('pause'); });
    const opt = { passive: false };
    touchLayer.addEventListener('pointerdown', e => this.onDown(e), opt);
    addEventListener('pointermove', e => this.onMove(e), opt);
    addEventListener('pointerup', e => this.onUp(e), opt);
    addEventListener('pointercancel', e => this.onUp(e), opt);
    touchLayer.addEventListener('wheel', e => { this.zoom += Math.sign(e.deltaY); e.preventDefault(); }, opt);
    // Stop the page from scrolling, zooming or showing context menus while playing.
    for (const ev of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'contextmenu'])
      touchLayer.addEventListener(ev, e => e.preventDefault(), opt);
  }

  btnAt(x, y) {
    for (const [name, el] of Object.entries(this.ui.buttons)) {
      if (!el.offsetParent && name !== 'pause') continue;
      const r = el.getBoundingClientRect();
      const pad = 10;
      if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return name;
    }
    return null;
  }

  onDown(e) {
    e.preventDefault();
    if (!this.enabled) return;
    const x = e.clientX, y = e.clientY;
    const btn = this.btnAt(x, y);
    let role;
    if (btn) {
      role = 'btn:' + btn;
      if (btn in this.touchBtn) { this.touchBtn[btn] = true; this.pressed.add(btn); }
      else this.pressed.add(btn); // pause, camReset
      this.ui.buttons[btn].classList.add('down');
    } else if (e.pointerType === 'mouse') {
      role = 'cam';
    } else if (x < innerWidth * 0.45 && ![...this.pointers.values()].some(p => p.role === 'stick')) {
      role = 'stick';
      this.stick.active = true;
      this.ui.placeStick(x, y);
    } else role = 'cam';
    this.pointers.set(e.pointerId, { role, sx: x, sy: y, x, y });
    try { this.layer.setPointerCapture(e.pointerId); } catch (_) {}
  }

  onMove(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const x = e.clientX, y = e.clientY;
    if (p.role === 'stick') {
      const R = this.ui.stickRadius();
      let dx = x - p.sx, dy = y - p.sy;
      const d = Math.hypot(dx, dy);
      if (d > R) { // drag the base along so the stick never "runs out"
        const k = (d - R) / d; p.sx += dx * k; p.sy += dy * k; dx = x - p.sx; dy = y - p.sy;
        this.ui.placeStick(p.sx, p.sy);
      }
      let m = Math.min(1, Math.hypot(dx, dy) / R);
      const dead = 0.12;
      m = m < dead ? 0 : Math.min(1, ((m - dead) / (1 - dead)) * this.settings.stickSens);
      const a = Math.atan2(dy, dx);
      this.stick.x = Math.cos(a) * m; this.stick.y = Math.sin(a) * m;
      this.ui.moveKnob(dx, dy);
    } else if (p.role === 'cam') {
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) { p.x = x; p.y = y; return; }
      this.camDX += x - p.x; this.camDY += y - p.y;
    }
    p.x = x; p.y = y;
  }

  onUp(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    if (p.role === 'stick') { this.stick.x = this.stick.y = 0; this.stick.active = false; this.ui.releaseStick(); }
    else if (p.role.startsWith('btn:')) {
      const b = p.role.slice(4);
      if (b in this.touchBtn) this.touchBtn[b] = false;
      this.ui.buttons[b]?.classList.remove('down');
    }
  }

  releaseAllTouches() {
    for (const id of [...this.pointers.keys()]) this.onUp({ pointerId: id });
    this.camDX = this.camDY = 0;
  }

  pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads && [...pads].find(p => p && p.mapping === 'standard');
    if (!gp) return null;
    const ax = (i) => Math.abs(gp.axes[i]) > 0.15 ? gp.axes[i] : 0;
    const b = (i) => !!gp.buttons[i]?.pressed;
    const now = { jump: b(0), action: b(2) || b(1), crouch: b(6) || b(7) || b(4), pause: b(9), camReset: b(5) || b(10) };
    for (const k in now) if (now[k] && !this.lastPad[k]) this.pressed.add(k);
    this.lastPad = now;
    return { mx: ax(0), my: ax(1), cx: ax(2), cy: ax(3), ...now };
  }

  // Snapshot for this frame.
  read(dt) {
    const k = this.keys, pad = this.pollPad();
    let mx = (k.has('right') ? 1 : 0) - (k.has('left') ? 1 : 0);
    let my = (k.has('down') ? 1 : 0) - (k.has('up') ? 1 : 0);
    let kb = Math.hypot(mx, my); if (kb > 1) { mx /= kb; my /= kb; }
    // keyboard walks unless Shift is held: full speed is "run", Shift adds sprint
    let source = kb > 0 ? 'kb' : null;
    if (!source && this.stick.active) { mx = this.stick.x; my = this.stick.y; source = 'touch'; }
    if (!source && pad && Math.hypot(pad.mx, pad.my) > 0) { mx = pad.mx; my = pad.my; source = 'pad'; }
    const s = this.settings.camSens;
    let camX = this.camDX * 0.0065 * s, camY = this.camDY * 0.0045 * s;
    if (k.has('camL')) camX -= 2.6 * dt; if (k.has('camR')) camX += 2.6 * dt;
    if (pad) { camX += pad.cx * 3 * dt * s; camY += pad.cy * 2 * dt * s; }
    if (this.settings.invertY) camY = -camY;
    this.camDX = this.camDY = 0;
    const zoom = this.zoom; this.zoom = 0;
    const st = {
      mx, my, source,
      jump: k.has('jump') || this.touchBtn.jump || !!pad?.jump,
      action: k.has('action') || this.touchBtn.action || !!pad?.action,
      crouch: k.has('crouch') || this.touchBtn.crouch || !!pad?.crouch,
      sprint: k.has('sprint'),
      jumpP: this.pressed.has('jump'), actionP: this.pressed.has('action'), crouchP: this.pressed.has('crouch'),
      pauseP: this.pressed.has('pause'), camResetP: this.pressed.has('camReset'),
      camX, camY, zoom,
    };
    this.pressed.clear();
    return st;
  }
}
