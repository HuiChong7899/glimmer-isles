// Interactive level objects. Each has update(dt, game) and optional collider callbacks.
import * as THREE from '../../vendor/three.module.min.js';
import * as M from './models.js';

const d2 = (a, x, y, z) => (a.x - x) ** 2 + (a.y - y) ** 2 + (a.z - z) ** 2;

// ---------- glimmers (all in one InstancedMesh per colour) ----------
export class Glimmers {
  constructor(scene, cap = 400) {
    this.items = [];
    this.inst = new THREE.InstancedMesh(M.glimmerGeo, M.glimmerMat, cap);
    this.inst.castShadow = true; this.inst.frustumCulled = false;
    this.inst2 = new THREE.InstancedMesh(M.glimmerGeo, M.glimmerBlueMat, 64);
    this.inst2.castShadow = true; this.inst2.frustumCulled = false;
    scene.add(this.inst, this.inst2);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.s = new THREE.Vector3(); this.v = new THREE.Vector3();
    this.t = 0;
  }
  add(x, y, z, o = {}) {
    const g = { x, y, z, alive: !o.hidden, hidden: !!o.hidden, value: o.pink ? 5 : 1, pink: !!o.pink, vx: 0, vy: 0, vz: 0, dyn: false, delay: 0, phase: Math.random() * 6, life: Infinity, counted: !o.bonus };
    this.items.push(g); return g;
  }
  // a line or arc of glimmers
  line(a, b, n, o) { for (let i = 0; i < n; i++) { const t = n === 1 ? 0 : i / (n - 1); this.add(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, o); } }
  arc(a, b, h, n, o) { for (let i = 0; i < n; i++) { const t = i / (n - 1); this.add(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + Math.sin(t * Math.PI) * h, a[2] + (b[2] - a[2]) * t, o); } }
  circle(c, r, n, o) { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; this.add(c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r, o); } }
  // pop glimmers out of a crate / enemy, they fall and can be collected
  burst(pos, n, phys) {
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + Math.random();
      const g = this.add(pos.x, pos.y + 0.5, pos.z, { bonus: true });
      Object.assign(g, { dyn: true, vx: Math.cos(a) * 2.5, vy: 7 + Math.random() * 2, vz: Math.sin(a) * 2.5, delay: 0.35, life: 12 });
    }
  }
  get total() { return this.items.filter(g => g.counted).reduce((s, g) => s + g.value, 0); }

  update(dt, game) {
    this.t += dt;
    const p = game.player.pos, py = p.y + 0.6, phys = game.phys;
    let n1 = 0, n2 = 0;
    const m = this.m;
    this.e.set(0, this.t * 2.6, 0); this.q.setFromEuler(this.e);
    for (const g of this.items) {
      if (!g.alive) continue;
      if (g.dyn) {
        g.life -= dt; g.delay -= dt;
        g.vy -= 30 * dt; g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
        const gr = phys.groundAt(g.x, g.z, g.y + 0.6);
        if (gr && g.y < gr.y + 0.4) { g.y = gr.y + 0.4; g.vy = Math.abs(g.vy) > 3 ? -g.vy * 0.4 : 0; g.vx *= 0.7; g.vz *= 0.7; }
        if (g.y < -20 || g.life <= 0) { g.alive = false; continue; }
        // gentle magnet so scattered glimmers are easy to scoop up
        if (g.delay <= 0) {
          const mx = p.x - g.x, my = py - g.y, mz = p.z - g.z, md = Math.hypot(mx, my, mz);
          if (md < 3) { const k = Math.min(1, (3 - md) * 4 * dt); g.x += mx * k; g.y += my * k; g.z += mz * k; }
        }
      }
      // collect
      if (g.delay <= 0 && (g.x - p.x) ** 2 + (g.y - py) ** 2 + (g.z - p.z) ** 2 < 1.05) {
        g.alive = false; game.collectGlimmer(g); continue;
      }
      const bob = Math.sin(this.t * 3 + g.phase) * 0.08;
      const sc = g.life < 3 ? (Math.floor(g.life * 8) % 2 ? 1 : 0.3) : 1;
      m.compose(this.v.set(g.x, g.y + bob, g.z), this.q, this.s.set(sc, sc, sc));
      if (g.pink) this.inst2.setMatrixAt(n2++, m); else this.inst.setMatrixAt(n1++, m);
    }
    this.inst.count = n1; this.inst2.count = n2;
    this.inst.instanceMatrix.needsUpdate = true; this.inst2.instanceMatrix.needsUpdate = true;
  }
}

// ---------- generic pickup (shard, life leaf) ----------
export class Pickup {
  constructor(game, kind, x, y, z, o = {}) {
    this.kind = kind; this.id = o.id; this.pos = new THREE.Vector3(x, y, z); this.base = y;
    this.model = kind === 'shard' ? M.buildShard() : M.buildLifeLeaf();
    this.root = this.model.root; this.root.position.copy(this.pos); game.scene.add(this.root);
    this.alive = !o.hidden; this.root.visible = this.alive; this.t = Math.random() * 5;
    if (o.collected) { this.ghost = true; this.root.traverse(m => { if (m.material) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = 0.35; } }); }
  }
  reveal(game) { this.alive = true; this.root.visible = true; this.pos.y += 0; game.particles.sparkle(this.pos, 0xffe27a, 20, 6); }
  update(dt, game) {
    if (!this.alive) return;
    this.t += dt;
    this.root.position.set(this.pos.x, this.base + Math.sin(this.t * 2) * 0.25, this.pos.z);
    this.root.rotation.y = this.t * 1.6;
    if (this.model.ring) this.model.ring.rotation.z = this.t * 2;
    const p = game.player.pos;
    if (d2(this.root.position, p.x, p.y + 0.6, p.z) < 1.8) {
      this.alive = false; this.root.visible = false;
      game.collectPickup(this);
    }
  }
}

// ---------- platforms ----------
const platMat = (c) => M.toon(c);
export class MovingPlatform {
  // o: { shape:'box'|'cyl', w,d,r,h, color, path: fn(t)->{x,y,z,yaw}, top }
  constructor(game, o) {
    this.o = o; this.t = o.phase || 0;
    const h = o.h || 0.7;
    let geo;
    if (o.shape === 'cyl') geo = new THREE.CylinderGeometry(o.r, o.r * 0.92, h, 24);
    else geo = new THREE.BoxGeometry(o.w, h, o.d);
    this.mesh = new THREE.Group();
    const body = M.mesh(geo, platMat(o.color || 0xf3e3c2), 0, -h / 2, 0, this.mesh); body.receiveShadow = true;
    const trimGeo = o.shape === 'cyl' ? new THREE.CylinderGeometry(o.r + 0.05, o.r + 0.05, 0.16, 24) : new THREE.BoxGeometry(o.w + 0.1, 0.16, o.d + 0.1);
    M.mesh(trimGeo, platMat(o.trim || 0x4fc2ff), 0, -0.08, 0, this.mesh).receiveShadow = true;
    if (o.arrows) { // small markers for direction readability
      const a = M.mesh(new THREE.ConeGeometry(0.25, 0.5, 4), platMat(0xffffff), 0, 0.05, 0, this.mesh); a.rotation.x = Math.PI / 2; a.scale.y = 0.4;
    }
    game.scene.add(this.mesh);
    const p0 = o.path(this.t);
    this.col = game.phys.add(o.shape === 'cyl' ? 'cyl' : 'box', { x: p0.x, z: p0.z, yaw: p0.yaw || 0, top: p0.y, bottom: p0.y - h, hx: (o.w || 0) / 2, hz: (o.d || 0) / 2, r: o.r, surface: 'stone', owner: this });
    this.col.moving = true; this.h = h; this.unsafe = true;
    this.sync();
  }
  fixedUpdate(dt) {
    this.col.savePrev(); this.t += dt;
    const p = this.o.path(this.t);
    this.col.x = p.x; this.col.z = p.z; this.col.yaw = p.yaw || 0; this.col.top = p.y; this.col.bottom = p.y - this.h;
  }
  sync() { this.mesh.position.set(this.col.x, this.col.top, this.col.z); this.mesh.rotation.y = this.col.yaw; }
  update() { this.sync(); }
}

export class FadePlatform {
  constructor(game, x, y, z, w = 2.4, d = 2.4) {
    this.mesh = new THREE.Group();
    this.mat = new THREE.MeshToonMaterial({ color: 0xffa8d8, transparent: true, opacity: 1, gradientMap: M.toon(0).gradientMap });
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d), this.mat); b.position.y = -0.25; b.castShadow = b.receiveShadow = true; this.mesh.add(b);
    const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 12), M.toon(0xffffff)); dot.position.y = 0.01; this.mesh.add(dot);
    this.mesh.position.set(x, y, z); game.scene.add(this.mesh);
    this.col = game.phys.add('box', { x, z, top: y, bottom: y - 0.5, hx: w / 2, hz: d / 2, surface: 'cloud', owner: this });
    this.state = 'solid'; this.t = 0; this.x = x; this.y = y; this.z = z; this.unsafe = true;
  }
  onStand() { if (this.state === 'solid') { this.state = 'shaking'; this.t = 0.7; } }
  update(dt, game) {
    if (this.state === 'shaking') {
      this.t -= dt;
      this.mesh.position.x = this.x + Math.sin(this.t * 60) * 0.06;
      this.mat.opacity = 0.5 + 0.5 * Math.abs(Math.sin(this.t * 20));
      if (this.t <= 0) { this.state = 'gone'; this.t = 2.8; this.col.enabled = false; this.mesh.visible = false; game.sfx('vanish'); game.particles.poof(new THREE.Vector3(this.x, this.y - 0.5, this.z), 0xffc8ea, 8); }
    } else if (this.state === 'gone') {
      this.t -= dt;
      if (this.t <= 0) {
        // don't respawn inside the player
        const p = game.player.pos;
        if (Math.abs(p.x - this.x) < 1.8 && Math.abs(p.z - this.z) < 1.8 && Math.abs(p.y - this.y) < 1.5) { this.t = 0.3; return; }
        this.state = 'solid'; this.col.enabled = true; this.mesh.visible = true; this.mat.opacity = 1; this.mesh.position.x = this.x;
        this.mesh.scale.setScalar(0.2);
      }
    } else if (this.mesh.scale.x < 1) this.mesh.scale.setScalar(Math.min(1, this.mesh.scale.x + dt * 5));
  }
}

// ---------- breakable crate ----------
let crateTexture = null;
export class Crate {
  constructor(game, x, y, z, reward = 4) {
    crateTexture ||= M.crateTex();
    this.mesh = M.buildCrate(crateTexture); this.mesh.position.set(x, y + 0.6, z); game.scene.add(this.mesh);
    this.col = game.phys.add('box', { x, z, top: y + 1.2, bottom: y, hx: 0.6, hz: 0.6, surface: 'wood', owner: this });
    this.reward = reward; this.alive = true; this.pos = new THREE.Vector3(x, y, z); this.wob = 0;
  }
  onHeadHit(game) { this.smash(game); }
  onPound(game) { this.smash(game); }
  smash(game) {
    if (!this.alive) return;
    this.alive = false; this.col.enabled = false; game.phys.remove(this.col);
    game.scene.remove(this.mesh);
    game.sfx('crate'); game.particles.poof(this.pos.clone().setY(this.pos.y + 0.3), 0xd99a4e, 14);
    if (typeof this.reward === 'function') this.reward(game, this);
    else game.glimmers.burst(this.pos.clone().setY(this.pos.y + 0.6), this.reward);
    game.addScore(50, this.pos);
  }
  update(dt) {}
}

// ---------- bounce pads ----------
export class Spring {
  constructor(game, x, y, z, power = 25) {
    this.m = M.buildSpring(); this.m.root.position.set(x, y, z); game.scene.add(this.m.root);
    this.col = game.phys.add('cyl', { x, z, r: 0.68, top: y + 0.93, bottom: y, owner: this, surface: 'stone' });
    this.power = power; this.comp = 0; this.unsafe = true;
  }
  onStand(player) {
    player.bounce(this.power, 'spring'); this.comp = 1;
    player.game.sfx('spring'); player.game.particles.ring(player.pos, 0xffffff);
  }
  update(dt) {
    this.comp = Math.max(0, this.comp - dt * 4);
    const s = 1 - Math.sin(this.comp * Math.PI) * 0.4;
    this.m.coil.scale.y = s; this.m.plate.position.y = 0.85 * s + 0.06;
  }
}
export class Bloom {
  constructor(game, x, y, z, power = 17) {
    this.m = M.buildBloom(); this.m.root.position.set(x, y, z); game.scene.add(this.m.root);
    this.col = game.phys.add('cyl', { x, z, r: 1.0, top: y + 0.83, bottom: y, owner: this, surface: 'grass' });
    this.power = power; this.comp = 0; this.t = Math.random() * 5; this.unsafe = true;
  }
  onStand(player) {
    const held = player.game.lastInput?.jump;
    player.bounce(held ? this.power * 1.22 : this.power, 'bloomed'); this.comp = 1;
    player.game.sfx('bloom'); player.game.particles.sparkle(player.pos.clone().setY(player.pos.y + 0.3), 0xff9fd0, 8, 3);
  }
  update(dt) {
    this.t += dt; this.comp = Math.max(0, this.comp - dt * 3.5);
    const s = 1 - Math.sin(this.comp * Math.PI) * 0.45;
    this.m.head.scale.set(1 + (1 - s) * 0.4, s, 1 + (1 - s) * 0.4);
    this.m.head.rotation.y = Math.sin(this.t) * 0.2;
  }
}

// ---------- hazards ----------
export class Spinner {
  constructor(game, x, y, z, len = 4, speed = 1.6) {
    this.m = M.buildSpinner(len); this.m.root.position.set(x, y, z); game.scene.add(this.m.root);
    this.col = game.phys.add('cyl', { x, z, r: 0.55, top: y + 1.3, bottom: y, owner: this, surface: 'stone' });
    this.x = x; this.y = y; this.z = z; this.len = len; this.speed = speed; this.a = 0;
  }
  update(dt, game) {
    this.a += this.speed * dt; this.m.bar.rotation.y = this.a;
    const p = game.player.pos;
    if (p.y > this.y + 1.0 + 0.35 || p.y + 1.2 < this.y + 0.7) return;
    // distance from player to the bar segment in XZ
    const dx = Math.cos(this.a), dz = -Math.sin(this.a);
    const rx = p.x - this.x, rz = p.z - this.z;
    const t = Math.max(-this.len, Math.min(this.len, rx * dx + rz * dz));
    const ex = rx - dx * t, ez = rz - dz * t;
    if (ex * ex + ez * ez < 0.75 ** 2 && Math.abs(t) > 0.5) game.hurtPlayer(this.x + dx * t, this.z + dz * t);
  }
}

// ---------- checkpoint & goal ----------
export class Checkpoint {
  constructor(game, x, y, z, yaw = 0) {
    this.m = M.buildCheckpoint(); this.m.root.position.set(x, y, z); this.m.root.rotation.y = yaw; game.scene.add(this.m.root);
    this.pos = new THREE.Vector3(x, y, z); this.yaw = yaw; this.active = false; this.t = 0;
    game.phys.add('cyl', { x, z, r: 0.55, top: y + 0.3, bottom: y, camBlock: false });
  }
  activate(game) {
    this.active = true;
    this.m.lampMat.color.set(0xffe46b); this.m.lampMat.emissive.set(0xff9f1a);
    this.m.banner.material = M.toon(0xff6fb0).clone(); this.m.banner.material.side = THREE.DoubleSide;
    game.sfx('checkpoint'); game.particles.sparkle(this.pos.clone().setY(this.pos.y + 2.2), 0xffe46b, 26, 6);
    game.particles.ring(this.pos, 0xffe46b, 1.4);
  }
  update(dt, game) {
    this.t += dt;
    if (this.active) this.m.banner.rotation.y = Math.sin(this.t * 3) * 0.25;
    if (!this.active && d2(this.pos, game.player.pos.x, game.player.pos.y, game.player.pos.z) < 3.2) game.reachCheckpoint(this);
  }
}
export class Goal {
  constructor(game, x, y, z) {
    this.m = M.buildBeacon(); this.m.root.position.set(x, y, z); game.scene.add(this.m.root);
    this.pos = new THREE.Vector3(x, y, z); this.t = 0; this.done = false;
    game.phys.add('cyl', { x, z, r: 1.6, top: y + 0.6, bottom: y - 0.1 });
    game.phys.add('cyl', { x, z, r: 1.15, top: y + 1.8, bottom: y + 0.6 });
  }
  update(dt, game) {
    this.t += dt;
    this.m.orb.position.y = 3.1 + Math.sin(this.t * 2) * 0.2; this.m.orb.rotation.y = this.t;
    this.m.rings[0].rotation.set(this.t * 1.3, this.t * 0.7, 0); this.m.rings[1].rotation.set(-this.t, 0, this.t * 0.9);
    this.m.beam.material.opacity = 0.12 + Math.sin(this.t * 3) * 0.04;
    if (this.done) return;
    const p = game.player.pos, o = this.m.orb.position;
    const dx = p.x - this.pos.x, dz = p.z - this.pos.z, dy = (p.y + 0.6) - (this.pos.y + o.y);
    if (dx * dx + dz * dz < 2.4 ** 2 && p.y > this.pos.y - 0.6 && dy < 2) { this.done = true; game.reachGoal(this); }
  }
}

// ---------- stump: ground-pound it to reveal a secret ----------
export class Stump {
  constructor(game, x, y, z, reward) {
    this.m = M.buildStump(); this.m.root.position.set(x, y, z); game.scene.add(this.m.root);
    this.col = game.phys.add('cyl', { x, z, r: 0.8, top: y + 0.72, bottom: y, owner: this, surface: 'wood' });
    this.reward = reward; this.used = false; this.t = 0; this.pos = new THREE.Vector3(x, y, z);
  }
  onPound(game) {
    if (this.used) return;
    this.used = true; this.m.mark.visible = false;
    this.col.top -= 0.45; this.m.root.scale.y = 0.4; this.m.root.position.y -= 0.0;
    game.sfx('secret'); game.particles.sparkle(this.pos.clone().setY(this.pos.y + 1), 0xffc93d, 24, 6);
    this.reward(game);
  }
  update(dt) { this.t += dt; if (!this.used) this.m.mark.material.emissive?.setScalar(0); this.m.mark.scale.setScalar(1 + Math.sin(this.t * 4) * 0.08); }
}

// ---------- trigger zone (secret discovery, hints) ----------
export class Zone {
  constructor(x, y, z, r, h, fn) { this.x = x; this.y = y; this.z = z; this.r = r; this.h = h; this.fn = fn; this.fired = false; }
  update(dt, game) {
    if (this.fired) return;
    const p = game.player.pos;
    if ((p.x - this.x) ** 2 + (p.z - this.z) ** 2 < this.r * this.r && p.y > this.y - 0.5 && p.y < this.y + this.h) { this.fired = true; this.fn(game); }
  }
}
