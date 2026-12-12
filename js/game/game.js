// One play session of one level: builds the scene, runs fixed-step physics, rules, scoring.
import * as THREE from '../../vendor/three.module.min.js';
import { PhysicsWorld } from '../core/physics.js';
import { Particles } from '../core/particles.js';
import { GameCamera } from '../core/camera.js';
import { Player } from './player.js';
import { buildEnvironment } from './world.js';
import * as O from './objects.js';

const STEP = 1 / 120;

export class Game {
  constructor(app, level, opts = {}) {
    this.app = app; this.level = level; this.ui = app.ui; this.audio = app.audio;
    this.scene = new THREE.Scene();
    this.phys = new PhysicsWorld();
    this.particles = new Particles(this.scene);
    this.cam = new GameCamera(app.camera);
    this.cam.settings.distance = app.settings.camDist;
    this.cam.settings.autoFollow = app.settings.autoCam;
    this.env = buildEnvironment(this.scene, app.quality, level.theme);
    this.objects = []; this.enemies = []; this.checkpoints = []; this.spinners = []; this.pickups = [];
    this.glimmers = new O.Glimmers(this.scene);
    this.player = new Player(this);
    this.scene.add(this.player.root);

    // blob shadow: always visible, makes landings readable
    this.blob = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: 0x1a1030, transparent: true, opacity: 0.35, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2; this.blob.renderOrder = 2; this.scene.add(this.blob);

    const saved = app.save.level(level.id);
    this.prevShards = new Set(saved.shards || []);
    this.stats = { glimmers: 0, enemies: 0, secrets: 0, secretsTotal: 3, score: 0, time: 0, shards: new Set() };
    this.lives = opts.lives ?? 3; this.hearts = 3; this.nextLifeAt = 50;
    this.state = 'intro'; this.acc = 0; this.deadT = 0; this.respawnPoint = { pos: new THREE.Vector3(...level.spawn), yaw: level.spawnYaw };
    level.build(this);
    this.totalGlimmers = this.glimmers.total;
    this.player.reset(this.respawnPoint.pos, this.respawnPoint.yaw);
    this.cam.snap(this.player);
    this.cam.startIntro(new THREE.Vector3(18, 22, 30), this.player);
    this.ui.hud.update(this);
    if (!opts.menu) this.ui.toast(level.name, 'World ' + level.id, 2600);
  }

  // ---------- level-building API ----------
  addShard(id, x, y, z, hidden = false) {
    const p = new O.Pickup(this, 'shard', x, y, z, { id, hidden, collected: this.prevShards.has(id) });
    this.pickups.push(p); return p;
  }
  revealShard(id) { const p = this.pickups.find(p => p.id === id); if (p) p.reveal(this); }
  spawnPickup(kind, x, y, z) { const p = new O.Pickup(this, kind, x, y, z); this.pickups.push(p); this.particles.sparkle(p.pos, 0x8cff5a, 14, 5); return p; }

  // ---------- events ----------
  sfx(n, a) { this.audio.play(n, a); }
  shake(a) { this.cam.shake(a); }
  addScore(n, pos) { this.stats.score += n; if (pos && n >= 100) this.ui.floatText('+' + n, pos, this.app.camera); }
  collectGlimmer(g) {
    this.stats.glimmers += g.value; this.addScore(10 * g.value);
    this.sfx('glimmer', this.stats.glimmers);
    this.particles.sparkle(new THREE.Vector3(g.x, g.y, g.z), g.pink ? 0xff9fe8 : 0x9ff3ff, 6, 3);
    if (this.stats.glimmers >= this.nextLifeAt) { this.nextLifeAt += 50; this.lives++; this.sfx('life'); this.ui.toast('Extra life!', '50 glimmers', 1600); }
    this.ui.hud.bump('glim');
  }
  collectPickup(p) {
    if (p.kind === 'shard') {
      this.stats.shards.add(p.id); this.addScore(p.ghost ? 300 : 1000, p.pos);
      this.sfx('shard'); this.particles.sparkle(p.pos, 0xffd34d, 34, 8); this.particles.ring(p.pos, 0xffe27a, 1.6);
      this.ui.toast('Sun Shard!', `${this.stats.shards.size} of 3`, 2000); this.ui.hud.bump('shard');
    } else {
      this.lives++; this.addScore(500, p.pos); this.sfx('life'); this.particles.sparkle(p.pos, 0x8cff5a, 20, 6);
      this.ui.toast('Life Leaf!', '+1 life', 1500);
    }
  }
  secretFound(name) {
    this.stats.secrets++; this.sfx('secret'); this.addScore(500);
    this.ui.toast('Secret found!', name, 2200);
  }
  onHeadHit(c) {
    if (c.owner?.onHeadHit) c.owner.onHeadHit(this); else this.sfx('bump');
  }
  onPound(pos, ground) {
    if (ground?.owner?.onPound) ground.owner.onPound(this);
    // shockwave: defeat nearby enemies, break nearby crates
    for (const e of this.enemies) if (e.alive && Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) < 2.2 && Math.abs(e.pos.y - pos.y) < 1.2) e.kill(true, 'spin');
    for (const o of this.objects) if (o instanceof O.Crate && o.alive && Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) < 1.6 && Math.abs(o.pos.y + 1.2 - pos.y) < 0.4) o.smash(this);
  }
  reachCheckpoint(cp) {
    cp.activate(this);
    this.respawnPoint = { pos: cp.pos.clone().add(new THREE.Vector3(Math.sin(cp.yaw + Math.PI) * -1.5, 0.05, Math.cos(cp.yaw + Math.PI) * -1.5)), yaw: Math.PI };
    this.respawnPoint.pos.set(cp.pos.x - 1.5, cp.pos.y + 0.05, cp.pos.z);
    this.hearts = 3;
    this.ui.toast('Checkpoint!', 'Progress saved here', 1600);
  }
  hurtPlayer(fx, fz) {
    if (this.state !== 'play') return;
    if (!this.player.hurt(fx, fz)) return;
    this.hearts--; this.sfx('hurt'); this.shake(0.4);
    this.particles.sparkle(this.player.pos.clone().setY(this.player.pos.y + 0.8), 0xffffff, 10, 4);
    this.ui.hud.bump('heart');
    if (this.hearts <= 0) this.die('hurt');
  }
  die(why) {
    if (this.state !== 'play') return;
    this.state = 'dying'; this.deadT = 0; this.player.dead = true;
    this.sfx(why === 'fall' ? 'fall' : 'hurt');
    this.ui.fade(true, 0.9);
  }
  respawn() {
    this.lives--;
    if (this.lives < 0) { this.state = 'gameover'; this.sfx('gameover'); this.ui.showGameOver(this); return; }
    this.hearts = 3; this.player.reset(this.respawnPoint.pos, this.respawnPoint.yaw); this.player.invuln = 1.5;
    this.cam.snap(this.player); this.state = 'play'; this.ui.fade(false, 0.5);
  }
  reachGoal(goal) {
    if (this.state !== 'play') return;
    this.state = 'victory'; this.victoryT = 0;
    this.player.startVictory();
    const v = this.player.body.vel; v.x = v.z = 0;
    this.cam.startVictory(this.player.pos);
    this.audio.music(null); this.sfx('goal');
    this.particles.confetti(goal.pos.clone().setY(goal.pos.y + 2), 90);
    this.ui.hud.hide();
  }

  // ---------- loop ----------
  update(dt, inp) {
    this.lastInput = inp;
    const pl = this.player;
    if (this.state === 'intro') {
      if (inp.jumpP || inp.actionP || inp.camX || this.cam.mode !== 'intro') { this.cam.skipIntro(); this.state = 'play'; inp.jumpP = false; }
    }
    if (this.state === 'play' || this.state === 'victory' || this.state === 'intro' || this.state === 'dying') {
      if (this.state === 'play') this.stats.time += dt;
      this.acc = Math.min(this.acc + dt, 0.1);
      const pin = this.state === 'play' ? inp : { mx: 0, my: 0, jump: false, jumpP: false, crouchP: false, actionP: false, crouch: false, sprint: false };
      let first = true;
      while (this.acc >= STEP) {
        for (const o of this.objects) if (o.fixedUpdate) o.fixedUpdate(STEP);
        if (this.state !== 'dying') pl.step(STEP, first ? pin : { ...pin, jumpP: false, crouchP: false, actionP: false }, this.cam.yaw, this.phys);
        first = false; this.acc -= STEP;
      }
      if (this.state === 'play' && pl.pos.y < this.level.killY) this.die('fall');
    }
    if (inp.camResetP) this.cam.reset(pl);

    for (const o of this.objects) o.update(dt, this);
    for (const e of this.enemies) e.update(dt);
    for (const p of this.pickups) p.update(dt, this);
    for (const s of this.spinners) s.update(dt);
    this.glimmers.update(dt, this);
    this.particles.update(dt);
    pl.syncModel(dt);

    // blob shadow
    const gr = this.phys.groundAt(pl.pos.x, pl.pos.z, pl.pos.y + 0.1);
    if (gr && !pl.dead) {
      const h = pl.pos.y - gr.y; this.blob.visible = true;
      this.blob.position.set(pl.pos.x, gr.y + 0.03, pl.pos.z);
      const s = Math.max(0.35, 1 - h * 0.06); this.blob.scale.setScalar(s); this.blob.material.opacity = 0.38 * s;
    } else this.blob.visible = false;

    this.cam.update(dt, pl, this.state === 'play' || this.state === 'intro' ? inp : null, this.phys);
    this.env.update(dt, pl.pos);

    if (this.state === 'dying') { this.deadT += dt; if (this.deadT > 1.1) this.respawn(); }
    if (this.state === 'victory') {
      this.victoryT += dt;
      if (this.victoryT > 0.4 && this.victoryT < 2.6 && Math.random() < dt * 4) this.particles.confetti(pl.pos, 20);
      if (this.victoryT > 3.2 && !this.summaryShown) { this.summaryShown = true; this.app.levelComplete(this); }
    }
    this.ui.hud.update(this);
  }

  dispose() {
    this.scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) { if (m.map && m.map.isCanvasTexture) m.map.dispose(); }
    });
    this.scene.clear();
  }
}
