// DOM user interface: screens, HUD, toasts, touch-control visuals and settings bindings.
const $ = (s) => document.querySelector(s);

export const WORLDS = [
  { n: 1, name: 'Grassland Kingdom', color: '#4fb53a', levels: ['1-1'] },
  { n: 2, name: 'Sky Islands', color: '#4f8ee2', levels: [] },
  { n: 3, name: 'Desert Adventure', color: '#e0a03a', levels: [] },
  { n: 4, name: 'Frozen Mountain', color: '#6fb8d8', levels: [] },
  { n: 5, name: 'Lava Fortress', color: '#d8553a', levels: [] },
];

export class UI {
  constructor() {
    this.buttons = { jump: $('#b-jump'), action: $('#b-action'), crouch: $('#b-crouch'), camReset: $('#b-cam'), pause: $('#b-pause') };
    this.stickEl = $('#stick'); this.knob = $('#knob'); this.touch = $('#touch');
    this.overlay = $('#overlay'); this.history = [];
    this.hud = new HUD();
    this.toastEl = $('#toast'); this.floats = $('#floats'); this.fadeEl = $('#fade');
    this.handlers = {};
    this.overlay.addEventListener('click', (e) => {
      const b = e.target.closest('[data-go]'); if (!b) return;
      this.handlers.click?.(); this.handlers.go?.(b.dataset.go, b);
    });
    this.resetStick();
  }

  // ---------- screens ----------
  show(id, push = true) {
    const cur = this.current;
    if (push && cur && cur !== id) this.history.push(cur);
    for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== 's-' + id;
    this.overlay.hidden = false; this.current = id;
    this.overlay.classList.toggle('clear', id === 'pause' || id === 'complete' || id === 'gameover');
    const first = this.overlay.querySelector(`#s-${id} .btn.primary:not([hidden])`);
    if (first && matchMedia('(pointer: fine)').matches) first.focus({ preventScroll: true });
  }
  back() { const prev = this.history.pop(); if (prev) this.show(prev, false); }
  hideOverlay() { this.overlay.hidden = true; this.current = null; this.history = []; }

  loading(p, msg) { $('#load-bar').style.width = Math.round(p * 100) + '%'; if (msg) $('#load-msg').textContent = msg; }

  renderWorlds(save, onWorld) {
    const el = $('#world-cards');
    el.innerHTML = WORLDS.map(w => {
      const open = w.levels.length > 0;
      const done = w.levels.filter(id => save.level(id).done).length;
      return `<button class="card" data-world="${w.n}" style="background:${w.color}" ${open ? '' : 'disabled'}>
        <span class="tag">World ${w.n}</span><b>${w.name}</b><span class="tag">${open ? `${done}/${w.levels.length} cleared` : 'Coming soon'}</span></button>`;
    }).join('');
    el.onclick = (e) => { const c = e.target.closest('[data-world]'); if (c && !c.disabled) { this.handlers.click?.(); onWorld(+c.dataset.world); } };
  }
  renderLevels(save, world, levels, onLevel) {
    $('#levels-title').textContent = `World ${world.n}: ${world.name}`;
    const el = $('#level-cards');
    const slots = [...levels.map(l => ({ l })), { soon: `${world.n}-2` }, { soon: `${world.n}-3` }];
    el.innerHTML = slots.map(s => {
      if (s.soon) return `<button class="card" disabled style="background:${world.color}"><span class="tag">Level ${s.soon}</span><b>Coming soon</b><span class="tag">In a later update</span></button>`;
      const r = save.level(s.l.id), unlocked = save.isUnlocked(s.l.id);
      const shards = (r.shards || []).length;
      return `<button class="card" data-level="${s.l.id}" style="background:${world.color}" ${unlocked ? '' : 'disabled'}>
        <span class="tag">Level ${s.l.id}</span><b>${s.l.name}</b>
        <span class="stars">${'◆'.repeat(shards)}${'◇'.repeat(3 - shards)}</span>
        <span class="tag">${r.done ? `Best ${r.best.toLocaleString()}` : 'Not cleared yet'}</span></button>`;
    }).join('');
    el.onclick = (e) => { const c = e.target.closest('[data-level]'); if (c && !c.disabled) { this.handlers.click?.(); onLevel(c.dataset.level); } };
  }

  bindSettings(settings, onChange) {
    for (const [k, v] of Object.entries(settings)) {
      const el = document.getElementById('set-' + k); if (!el) continue;
      if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
      el.oninput = el.onchange = () => {
        settings[k] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value;
        onChange(k);
      };
    }
  }

  showComplete(game, result) {
    const s = game.stats, t = s.time, mm = Math.floor(t / 60), ss = Math.floor(t % 60).toString().padStart(2, '0');
    $('#c-name').textContent = `World ${game.level.id} · ${game.level.name}`;
    const items = [
      [result.score.toLocaleString(), 'Final score'],
      [`${s.glimmers}/${game.totalGlimmers}`, 'Glimmers'],
      [`${s.shards.size}/3`, 'Sun Shards'],
      [`${s.secrets}/${s.secretsTotal}`, 'Secrets'],
      [`${mm}:${ss}`, 'Time'],
      [`${s.enemies}`, 'Enemies bopped'],
    ];
    $('#c-summary').innerHTML = items.map(([b, l]) => `<div><b>${b}</b><span>${l}</span></div>`).join('');
    $('#c-best').textContent = result.newBest ? 'New best score!' : `Best: ${result.record.best.toLocaleString()}`;
    $('#btn-next').textContent = result.hasNext ? 'Next level' : 'More levels coming soon';
    $('#btn-next').disabled = !result.hasNext;
    this.show('complete', false);
  }
  showGameOver() { this.show('gameover', false); }

  toast(title, sub = '', ms = 1500) {
    this.toastEl.querySelector('b').textContent = title;
    this.toastEl.querySelector('span').textContent = sub;
    this.toastEl.classList.add('on');
    clearTimeout(this.toastT); this.toastT = setTimeout(() => this.toastEl.classList.remove('on'), ms);
  }
  floatText(text, pos, camera) {
    const v = pos.clone(); v.y += 1.5; v.project(camera);
    if (v.z > 1) return;
    const el = document.createElement('div'); el.className = 'float'; el.textContent = text;
    el.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; el.style.top = ((1 - v.y) / 2 * innerHeight) + 'px';
    this.floats.appendChild(el); setTimeout(() => el.remove(), 1000);
  }
  fade(on, s = 0.5) { this.fadeEl.style.transition = `opacity ${s}s`; this.fadeEl.style.opacity = on ? '1' : '0'; }

  // ---------- touch visuals ----------
  setTouchVisible(v) { this.touch.classList.toggle('hide-controls', !v); }
  setButtonScale(s) { document.documentElement.style.setProperty('--bs', s); }
  stickRadius() { return this.stickEl.offsetWidth * 0.42 || 55; }
  placeStick(x, y) {
    const s = this.stickEl.style; s.left = x + 'px'; s.top = y + 'px'; s.bottom = 'auto';
    this.stickEl.classList.add('on'); this.moveKnob(0, 0);
  }
  moveKnob(dx, dy) { this.knob.style.transform = `translate(${dx}px,${dy}px)`; }
  releaseStick() { this.resetStick(); }
  resetStick() {
    const s = this.stickEl.style; s.left = ''; s.top = ''; s.bottom = '';
    this.stickEl.classList.remove('on'); this.moveKnob(0, 0);
  }
}

class HUD {
  constructor() {
    this.el = $('#hud'); this.hearts = $('#hearts'); this.last = {};
    this.f = { lives: $('#lives'), glim: $('#glim'), glimT: $('#glim-total'), shards: $('#shards'), score: $('#score'), time: $('#time') };
  }
  show() { this.el.hidden = false; }
  hide() { this.el.hidden = true; }
  set(k, v) { if (this.last[k] !== v) { this.last[k] = v; return true; } return false; }
  update(g) {
    const s = g.stats;
    if (this.set('hearts', g.hearts)) this.hearts.innerHTML = [0, 1, 2].map(i => `<i class="${i < g.hearts ? '' : 'off'}"></i>`).join('');
    if (this.set('lives', g.lives)) this.f.lives.textContent = Math.max(0, g.lives);
    if (this.set('glim', s.glimmers)) this.f.glim.textContent = s.glimmers;
    if (this.set('glimT', g.totalGlimmers)) this.f.glimT.textContent = '/' + g.totalGlimmers;
    if (this.set('shards', s.shards.size)) this.f.shards.textContent = s.shards.size;
    if (this.set('score', s.score)) this.f.score.textContent = s.score.toLocaleString();
    const t = Math.floor(s.time), ts = `${Math.floor(t / 60)}:${(t % 60).toString().padStart(2, '0')}`;
    if (this.set('time', ts)) this.f.time.textContent = ts;
  }
  bump(which) {
    const el = which === 'glim' ? $('#glim-pill') : which === 'shard' ? $('#shard-pill') : this.hearts;
    el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('bump'), 160);
  }
}
