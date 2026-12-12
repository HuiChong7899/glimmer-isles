// Original enemies: Bumbleroot (patrols), Grumpuff (spots you and charges), Buzzwing (flies a loop).
import * as THREE from '../../vendor/three.module.min.js';
import * as M from './models.js';

class Enemy {
  constructor(game, model, x, y, z, o = {}) {
    this.game = game; this.m = model; this.root = model.root; game.scene.add(this.root);
    this.home = new THREE.Vector3(x, y, z); this.pos = new THREE.Vector3(x, y, z); this.vy = 0;
    this.r = o.r || 0.55; this.h = o.h || 1.0; this.yaw = o.yaw || 0; this.alive = true; this.dying = 0;
    this.respawn = o.respawn ?? 25; this.deadT = 0; this.t = Math.random() * 10; this.points = 100; this.flying = false;
    this.stompable = true;
  }
  ground(x, z, fromY) { const g = this.game.phys.groundAt(x, z, fromY + 0.5, 0.2); return g ? g.y : null; }
  // returns false if walking to (nx,nz) would leave the platform
  safeStep(nx, nz) {
    const gy = this.ground(nx + Math.sign(nx - this.pos.x) * 0.4, nz + Math.sign(nz - this.pos.z) * 0.4, this.pos.y);
    return gy !== null && Math.abs(gy - this.pos.y) < 0.6;
  }
  fall(dt) {
    if (this.flying) return;
    const gy = this.ground(this.pos.x, this.pos.z, this.pos.y);
    this.vy -= 40 * dt; this.pos.y += this.vy * dt;
    if (gy !== null && this.pos.y <= gy) { this.pos.y = gy; this.vy = 0; }
    if (this.pos.y < -15) this.kill(false);
  }
  kill(byPlayer = true, how = 'stomp') {
    if (!this.alive) return;
    this.alive = false; this.dying = how === 'stomp' ? 0.4 : 0.01; this.deadT = 0; this.how = how;
    const g = this.game;
    if (byPlayer) {
      g.sfx('stomp'); g.addScore(this.points, this.pos); g.stats.enemies++;
      g.glimmers.burst(this.pos.clone().setY(this.pos.y + 0.6), this.drop ?? 1);
    }
  }
  update(dt) {
    const g = this.game;
    if (!this.alive) {
      if (this.dying > 0) {
        this.dying -= dt;
        if (this.how === 'stomp') this.root.scale.set(1.4, Math.max(0.15, this.dying / 0.4 * 0.5), 1.4);
        if (this.dying <= 0) { this.root.visible = false; g.particles.poof(this.pos, 0xffffff, 12); g.sfx('poof'); }
      } else if (this.respawn > 0) {
        this.deadT += dt;
        const p = g.player.pos;
        if (this.deadT > this.respawn && this.home.distanceTo(p) > 14) this.revive();
      }
      return;
    }
    this.t += dt;
    this.think(dt);
    this.fall(dt);
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw;
    this.animate(dt);
    this.touchPlayer();
  }
  revive() {
    this.alive = true; this.root.visible = true; this.root.scale.set(1, 1, 1);
    this.pos.copy(this.home); this.vy = 0; this.state = 'idle';
    this.game.particles.poof(this.pos, 0xffffff, 8);
  }
  touchPlayer() {
    const pl = this.game.player; if (pl.dead || pl.victory) return;
    const p = pl.pos, b = pl.body;
    const dx = p.x - this.pos.x, dz = p.z - this.pos.z, hd = Math.hypot(dx, dz);
    const top = this.pos.y + this.h;
    if (hd > this.r + b.r + 0.1) return;
    if (p.y > top + 0.2 || p.y + b.h < this.pos.y) return;
    // stomp: coming down onto the top half
    if (this.stompable && b.vel.y <= 0.5 && p.y > this.pos.y + this.h * 0.45) {
      const pounding = pl.state === 'pound';
      this.kill(true, 'stomp');
      if (pounding) { this.game.particles.ring(this.pos, 0xffffff, 1.2); return; }
      pl.bounce(this.game.lastInput?.jump ? 15.5 : 11, 'stomp');
      this.game.particles.sparkle(this.pos.clone().setY(top), 0xffffff, 8, 4);
      return;
    }
    if (pl.spinT > 0 || pl.jumpKind === 'long' && b.vel.y < 0) { this.kill(true, 'spin'); return; }
    this.game.hurtPlayer(this.pos.x, this.pos.z);
  }
  dist2(p) { return (p.x - this.pos.x) ** 2 + (p.z - this.pos.z) ** 2; }
}

export class Bumbleroot extends Enemy {
  // patrols between waypoints
  constructor(game, x, y, z, pts) {
    super(game, M.buildBumbleroot(), x, y, z, { r: 0.55, h: 1.05 });
    this.pts = pts || [[x, z], [x, z]]; this.i = 1; this.wait = 0; this.speed = 2.2; this.drop = 2;
  }
  think(dt) {
    if (this.wait > 0) { this.wait -= dt; return; }
    const [tx, tz] = this.pts[this.i];
    const dx = tx - this.pos.x, dz = tz - this.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.2) { this.i = (this.i + 1) % this.pts.length; this.wait = 0.6; return; }
    const want = Math.atan2(dx, dz);
    this.yaw += Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw)) * Math.min(1, 6 * dt);
    const s = Math.min(d, this.speed * dt);
    const nx = this.pos.x + dx / d * s, nz = this.pos.z + dz / d * s;
    if (this.safeStep(nx, nz)) { this.pos.x = nx; this.pos.z = nz; }
    else { this.i = (this.i + 1) % this.pts.length; this.wait = 0.4; }
  }
  animate() {
    const w = this.wait > 0 ? 0 : 1, s = Math.sin(this.t * 9) * w;
    this.m.body.position.y = 0.5 + Math.abs(s) * 0.08; this.m.body.rotation.z = s * 0.08;
    this.m.feet[0].position.z = 0.05 + s * 0.2; this.m.feet[1].position.z = 0.05 - s * 0.2;
  }
}

export class Grumpuff extends Enemy {
  // wanders near home; when it sees the player it hops, flashes "!" and charges
  constructor(game, x, y, z, o = {}) {
    super(game, M.buildGrumpuff(), x, y, z, { r: 0.65, h: 1.2 });
    this.state = 'idle'; this.timer = 0; this.speed = 5.6; this.sight = o.sight || 8; this.leash = o.leash || 11; this.points = 150; this.drop = 3;
  }
  think(dt) {
    const g = this.game, p = g.player.pos, d2 = this.dist2(p), dy = Math.abs(p.y - this.pos.y);
    this.timer -= dt;
    const away = this.home.distanceTo(this.pos);
    switch (this.state) {
      case 'idle': {
        if (this.timer <= 0) { this.wx = this.home.x + (Math.random() - .5) * 4; this.wz = this.home.z + (Math.random() - .5) * 4; this.timer = 2 + Math.random() * 2; }
        this.walkTo(this.wx, this.wz, 1.3, dt);
        if (d2 < this.sight ** 2 && dy < 2.5 && !g.player.dead) { this.state = 'alert'; this.timer = 0.55; this.vy = 6; this.m.alert.visible = true; g.sfx('alert'); }
        break;
      }
      case 'alert':
        this.faceTo(p.x, p.z, dt, 12);
        if (this.timer <= 0) { this.state = 'chase'; this.timer = 4.5; this.m.alert.visible = false; }
        break;
      case 'chase': {
        const moved = this.walkTo(p.x, p.z, this.speed, dt);
        if (this.timer <= 0 || away > this.leash || dy > 3.5 || !moved) { this.state = 'tired'; this.timer = 1.4; }
        break;
      }
      case 'tired':
        if (this.timer <= 0) this.state = 'home';
        break;
      case 'home':
        if (this.walkTo(this.home.x, this.home.z, 2.2, dt) === 'arrived' || this.timer < -6) { this.state = 'idle'; this.timer = 1; }
        break;
    }
  }
  faceTo(x, z, dt, k = 8) { const want = Math.atan2(x - this.pos.x, z - this.pos.z); this.yaw += Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw)) * Math.min(1, k * dt); }
  walkTo(x, z, sp, dt) {
    const dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.3) return 'arrived';
    this.faceTo(x, z, dt);
    const s = Math.min(d, sp * dt), nx = this.pos.x + dx / d * s, nz = this.pos.z + dz / d * s;
    if (!this.safeStep(nx, nz)) return false;
    this.pos.x = nx; this.pos.z = nz; this.moving = sp; return true;
  }
  animate(dt) {
    const fast = this.state === 'chase', s = Math.sin(this.t * (fast ? 16 : 7));
    this.m.body.position.y = 0.62 + Math.abs(s) * (fast ? 0.18 : 0.06);
    this.m.body.rotation.x = fast ? 0.25 : 0;
    this.m.feet[0].position.z = 0.05 + s * 0.22; this.m.feet[1].position.z = 0.05 - s * 0.22;
    const sq = this.state === 'tired' ? 0.85 + Math.sin(this.t * 4) * 0.05 : 1;
    this.m.body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
  }
  revive() { super.revive(); this.m.alert.visible = false; }
}

export class Buzzwing extends Enemy {
  // flies a horizontal ellipse, bobbing. Stomp it for a big bounce.
  constructor(game, x, y, z, o = {}) {
    super(game, M.buildBuzzwing(), x, y, z, { r: 0.6, h: 0.75 });
    this.flying = true; this.rx = o.rx ?? 3; this.rz = o.rz ?? 0; this.speed = o.speed || 0.9; this.points = 150; this.drop = 2;
    this.phase = o.phase || 0;
  }
  think(dt) {
    const a = this.t * this.speed + this.phase;
    const nx = this.home.x + Math.cos(a) * this.rx, nz = this.home.z + Math.sin(a) * this.rz;
    const vx = nx - this.pos.x, vz = nz - this.pos.z;
    if (Math.abs(vx) + Math.abs(vz) > 1e-4) this.yaw = Math.atan2(vx, vz);
    this.pos.set(nx, this.home.y + Math.sin(this.t * 2.4) * 0.35, nz);
  }
  animate() {
    const f = Math.sin(this.t * 40) * 0.6;
    this.m.wings[0].rotation.z = 0.3 + f; this.m.wings[1].rotation.z = -0.3 - f;
    this.m.body.rotation.x = 0.15;
  }
  kill(byPlayer, how) { super.kill(byPlayer, how); this.flying = true; }
}
