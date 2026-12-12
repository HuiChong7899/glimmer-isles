// App shell: renderer, main loop, menus, settings and progress.
import * as THREE from '../vendor/three.module.min.js';
import { Input } from './core/input.js';
import { Audio } from './core/audio.js';
import { UI, WORLDS } from './ui.js';
import { Save } from './save.js';
import { Game } from './game/game.js';
import { level1 } from './game/level1.js';

const LEVELS = { '1-1': level1 };
const ORDER = ['1-1'];

class App {
  constructor() {
    this.ui = new UI();
    this.save = new Save();
    this.settings = this.save.settings;
    this.audio = new Audio();
    this.canvas = document.getElementById('game');
    this.isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    this.quality = this.pickQuality();
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: this.quality.aa, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);
    this.input = new Input(document.getElementById('touch'), this.ui);
    this.applySettings();
    this.resize(); addEventListener('resize', () => this.resize());
    screen.orientation?.addEventListener?.('change', () => setTimeout(() => this.resize(), 200));
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.game?.state === 'play') this.pause(); });
    this.ui.handlers.go = (what) => this.go(what);
    this.ui.handlers.click = () => { this.audio.unlock(); this.audio.play('click'); };
    document.getElementById('btn-reset-save').onclick = () => {
      if (this.confirmErase) { this.save.reset(); this.ui.toast('Progress erased', '', 1400); this.confirmErase = false; document.getElementById('btn-reset-save').textContent = 'Erase saved progress'; return; }
      this.confirmErase = true; document.getElementById('btn-reset-save').textContent = 'Tap again to erase everything';
    };
    // menu background scene: the level itself, slowly orbiting
    this.last = performance.now(); this.fpsT = 0; this.frames = 0; this.slowFrames = 0;
    this.renderer.setAnimationLoop(() => this.frame());
  }

  pickQuality() {
    const q = this.settings.quality;
    const dpr = window.devicePixelRatio || 1;
    const presets = {
      high: { pixelRatio: Math.min(dpr, 2), shadows: true, shadowSize: 2048, aa: true },
      medium: { pixelRatio: Math.min(dpr, 1.5), shadows: true, shadowSize: 1024, aa: true },
      low: { pixelRatio: Math.min(dpr, 1), shadows: false, shadowSize: 512, aa: false },
    };
    if (q !== 'auto') return { ...presets[q], name: q };
    return { ...(this.isTouch ? presets.medium : presets.high), name: this.isTouch ? 'medium' : 'high' };
  }

  applySettings(changed) {
    const s = this.settings;
    this.audio.vol.music = s.music; this.audio.vol.sfx = s.sfx; this.audio.vol.muted = s.muted; this.audio.applyVolume();
    Object.assign(this.input.settings, { stickSens: s.stickSens, camSens: s.camSens, invertY: s.invertY });
    this.ui.setButtonScale(s.buttonScale);
    const showTouch = s.touchControls === 'on' || (s.touchControls === 'auto' && this.isTouch);
    this.ui.setTouchVisible(showTouch);
    if (this.game) { this.game.cam.settings.distance = s.camDist; this.game.cam.settings.autoFollow = s.autoCam; }
    if (changed === 'quality') {
      this.quality = this.pickQuality();
      this.ui.toast('Graphics changed', 'Applies when the level restarts', 1800);
      this.resize();
    }
    this.save.write();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(this.quality.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1.3 ? 70 : 60; // wider view in narrow windows
    this.camera.updateProjectionMatrix();
  }

  async boot() {
    this.ui.show('loading', false);
    this.ui.loading(0.3, 'Growing the islands…');
    await new Promise(r => setTimeout(r, 30));
    // build the level once behind the menu so it doubles as the menu backdrop
    this.startLevel('1-1', { menu: true });
    this.ui.loading(1, 'Ready!');
    await new Promise(r => setTimeout(r, 150));
    this.toMenu();
  }

  toMenu() {
    document.body.classList.remove('playing');
    this.ui.hud.hide();
    if (!this.game || this.game.state !== 'menu') this.startLevel('1-1', { menu: true });
    document.getElementById('btn-continue').hidden = !this.save.hasProgress();
    document.getElementById('btn-play').textContent = this.save.hasProgress() ? 'New game' : 'Start adventure';
    this.ui.history = [];
    this.ui.show('main', false);
    this.audio.music('menu');
  }

  startLevel(id, opts = {}) {
    this.ui.fade(false, 0.4); // clear any death fade (e.g. after game over)
    this.game?.dispose();
    this.game = new Game(this, LEVELS[id], opts);
    this.levelId = id;
    if (opts.menu) { this.game.state = 'menu'; this.game.cam.mode = 'menu'; this.menuT = 0; this.ui.hud.hide(); return; }
    this.ui.hideOverlay(); this.ui.hud.show(); document.body.classList.add('playing');
    this.input.releaseAllTouches();
    this.audio.music('meadow');
  }

  go(what) {
    const u = this.ui;
    switch (what) {
      case 'play': case 'continue': {
        // continue: first unlocked level that isn't cleared, else the last level
        const id = what === 'continue' ? (ORDER.find(i => this.save.isUnlocked(i) && !this.save.level(i).done) || ORDER[ORDER.length - 1]) : '1-1';
        this.audio.unlock(); this.tryFullscreen(); this.startLevel(id); break;
      }
      case 'worlds': u.renderWorlds(this.save, (n) => {
        const w = WORLDS.find(w => w.n === n);
        u.renderLevels(this.save, w, w.levels.map(id => LEVELS[id]), (id) => { this.audio.unlock(); this.tryFullscreen(); this.startLevel(id); });
        u.show('levels');
      }); u.show('worlds'); break;
      case 'settings': u.bindSettings(this.settings, (k) => this.applySettings(k)); u.show('settings'); break;
      case 'help': u.show('help'); break;
      case 'main': u.history = []; u.show('main', false); break;
      case 'back': u.back(); break;
      case 'resume': this.resume(); break;
      case 'restart': this.startLevel(this.levelId); break;
      case 'quit': this.toMenu(); break;
      case 'next': {
        const i = ORDER.indexOf(this.levelId);
        if (ORDER[i + 1]) this.startLevel(ORDER[i + 1]);
        break;
      }
    }
  }

  tryFullscreen() {
    if (!this.isTouch || document.fullscreenElement) return;
    const el = document.documentElement;
    try {
      const p = el.requestFullscreen?.({ navigationUI: 'hide' });
      p?.then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
    } catch (_) {}
  }

  pause() {
    if (!this.game || this.game.state !== 'play') return;
    this.game.state = 'paused'; this.input.releaseAllTouches();
    this.ui.history = []; this.ui.show('pause', false);
  }
  resume() {
    if (!this.game || this.game.state !== 'paused') return;
    this.ui.hideOverlay(); this.game.state = 'play'; this.game.acc = 0; this.last = performance.now();
  }

  levelComplete(game) {
    const i = ORDER.indexOf(game.level.id), next = ORDER[i + 1];
    const timeBonus = Math.max(0, Math.round((300 - game.stats.time) * 10));
    const lifeBonus = Math.max(0, game.lives) * 500;
    game.stats.score += timeBonus + lifeBonus;
    const res = this.save.recordLevel(game.level.id, { score: game.stats.score, time: game.stats.time, glimmers: game.stats.glimmers, shards: [...game.stats.shards], unlock: next });
    document.body.classList.remove('playing');
    this.ui.showComplete(game, { score: game.stats.score, hasNext: !!next, ...res });
    this.audio.music('menu');
  }

  frame() {
    const now = performance.now();
    let dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    const g = this.game;
    const inp = this.input.read(dt);
    if (g) {
      if (g.state === 'menu') this.menuBackdrop(dt);
      else if (g.state === 'paused' || g.state === 'gameover') { if (inp.pauseP && g.state === 'paused') this.resume(); }
      else {
        if (inp.pauseP && (g.state === 'play')) this.pause();
        else g.update(dt, inp);
      }
      this.renderer.render(g.scene, this.camera);
    }
    this.watchPerformance(dt);
  }

  menuBackdrop(dt) {
    const g = this.game; this.menuT += dt;
    const a = this.menuT * 0.05;
    this.camera.position.set(Math.sin(a) * 34, 16 + Math.sin(this.menuT * 0.2) * 2, -40 + Math.cos(a) * 46);
    this.camera.lookAt(0, 2, -45);
    g.glimmers.update(dt, g); for (const o of g.objects) { o.fixedUpdate?.(dt); o.update?.(dt, g); }
    for (const e of g.enemies) e.update(dt); for (const s of g.spinners) s.update(dt);
    g.player.syncModel(dt); g.particles.update(dt);
    g.env.update(dt, new THREE.Vector3(0, 0, -45));
  }

  // On automatic quality, drop to a cheaper preset if the device struggles.
  watchPerformance(dt) {
    if (this.settings.quality !== 'auto' || this.game?.state !== 'play') return;
    this.fpsT += dt; this.frames++;
    if (this.fpsT >= 3) {
      const fps = this.frames / this.fpsT; this.fpsT = 0; this.frames = 0;
      if (fps < 40 && this.quality.name !== 'low') {
        this.slowFrames++;
        if (this.slowFrames >= 2) {
          this.quality = this.quality.name === 'high' ? { pixelRatio: Math.min(devicePixelRatio, 1.5), shadows: true, shadowSize: 1024, aa: true, name: 'medium' }
            : { pixelRatio: 1, shadows: false, shadowSize: 512, aa: false, name: 'low' };
          this.renderer.shadowMap.enabled = this.quality.shadows;
          this.game.env.sun.castShadow = this.quality.shadows;
          this.game.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
          this.resize(); this.slowFrames = 0;
        }
      } else this.slowFrames = 0;
    }
  }
}

const app = new App();
window.__app = app; // handy for debugging and automated tests
app.boot().catch(err => {
  console.error(err);
  document.getElementById('load-msg').textContent = 'Something went wrong starting the game: ' + err.message;
});
