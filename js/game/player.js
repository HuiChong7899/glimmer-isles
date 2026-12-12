// Player controller: movement, jump family, wall jump, long jump, backflip, ground pound, spin,
// plus procedural animation of the Pip model.
import * as THREE from '../../vendor/three.module.min.js';
import { buildHero } from './models.js';

const TAU = Math.PI * 2;
const P = {
  walk: 5.2, run: 9.0, sprint: 12.5,
  accel: 42, decel: 34, skidDecel: 70, airAccel: 24, turnRate: 16,
  gUp: 34, gCut: 70, gFall: 52, maxFall: 30,
  jump: [12.6, 15.2, 18.8], dJump: 12.4, wallJump: 14, wallPush: 8.5,
  longJumpY: 9.8, longJumpXZ: 15.5, backflipY: 19.5,
  poundSpeed: 30, coyote: 0.1, buffer: 0.13, chainWindow: 0.22,
};
const approach = (v, t, d) => v < t ? Math.min(v + d, t) : Math.max(v - d, t);
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class Player {
  constructor(game) {
    this.game = game;
    this.m = buildHero();
    this.root = this.m.root;
    this.body = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), r: 0.42, h: 1.25, grounded: false, ground: null };
    this.reset(new THREE.Vector3(), 0);
  }

  reset(pos, yaw) {
    const b = this.body;
    b.pos.copy(pos); b.vel.set(0, 0, 0); b.grounded = false; b.ground = null;
    this.yaw = yaw; this.state = 'air';
    this.coyote = 0; this.buffer = 0; this.jumpChain = 0; this.chainTimer = 0; this.lastJumpHeld = false;
    this.canDouble = true; this.canSpin = true; this.spinT = 0; this.spinCd = 0;
    this.poundT = 0; this.poundLand = 0; this.flip = 0; this.flipDir = 1; this.flipSpeed = 0;
    this.airLock = 0; this.hurtT = 0; this.invuln = 0; this.wall = null; this.wallGrace = 0;
    this.sprintT = 0; this.squash = 1; this.squashV = 0; this.animT = 0; this.stepT = 0;
    this.blink = 0; this.skid = false; this.crouch = false; this.jumpKind = 'none'; this.landT = 1;
    this.victory = false; this.dead = false; this.lastSafe = pos.clone(); this.airTime = 0;
    this.root.visible = true;
    this.syncModel(0);
  }

  get pos() { return this.body.pos; }
  get vel() { return this.body.vel; }
  hspeed() { return Math.hypot(this.body.vel.x, this.body.vel.z); }

  // ---------------- simulation (fixed step) ----------------
  step(dt, inp, camYaw, phys) {
    const b = this.body, v = b.vel, g = this.game;
    if (this.dead) return;
    if (this.victory) { v.x *= 0.85; v.z *= 0.85; v.y -= P.gFall * dt; phys.moveBody(b, dt); return; }

    // carry on moving platforms
    if (b.grounded && b.ground?.moving) { const dy = phys.carry(b); this.yaw += dy; }

    this.chainTimer -= dt; this.airLock -= dt; this.spinCd -= dt; this.invuln -= dt; this.hurtT -= dt;
    if (inp.jumpP) this.buffer = P.buffer; else this.buffer -= dt;

    // wish direction relative to the camera
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let wx = rx * inp.mx + fx * -inp.my, wz = rz * inp.mx + fz * -inp.my;
    let mag = Math.min(1, Math.hypot(wx, wz));
    if (this.hurtT > 0.6) mag = 0;
    if (mag > 0.001) { const l = Math.hypot(wx, wz); wx /= l; wz /= l; }
    // speed tier
    if (mag > 0.92 && b.grounded) this.sprintT += dt; else if (mag < 0.5) this.sprintT = 0;
    const autoSprint = inp.source !== 'kb' && this.sprintT > 1.1;
    let target = mag < 0.62 && inp.source !== 'kb' ? P.walk * (mag / 0.62) : P.run * mag;
    if ((inp.sprint || autoSprint) && mag > 0.5) target = P.sprint * mag;
    if (inp.source === 'kb' && !inp.sprint) target = P.run * mag;

    const hs = this.hspeed();
    const poundActive = this.poundT > 0 || this.state === 'pound';

    if (b.grounded) {
      this.coyote = P.coyote; this.canDouble = true; this.canSpin = true; this.airTime = 0;
      if (this.state === 'air' || this.state === 'pound' || this.state === 'wall') this.state = 'ground';
      this.crouch = inp.crouch && this.poundLand <= 0;
      const poundLock = this.poundLand > 0; this.poundLand -= dt;
      // horizontal control
      if (poundLock) { v.x = approach(v.x, 0, 60 * dt); v.z = approach(v.z, 0, 60 * dt); }
      else if (this.crouch) {
        v.x = approach(v.x, 0, 14 * dt); v.z = approach(v.z, 0, 14 * dt);
        if (mag > 0.1) this.yaw += angDiff(this.yaw, Math.atan2(wx, wz)) * Math.min(1, 8 * dt);
      } else if (mag > 0.05) {
        const vdot = hs > 0.1 ? (v.x * wx + v.z * wz) / hs : 1;
        this.skid = hs > 6.5 && vdot < -0.55;
        if (this.skid) {
          v.x = approach(v.x, 0, P.skidDecel * dt); v.z = approach(v.z, 0, P.skidDecel * dt);
          if (Math.random() < 0.5) g.particles.dust(b.pos, 1);
        } else {
          // rotate velocity towards the wish direction, then accelerate
          const desiredYaw = Math.atan2(wx, wz);
          const turn = hs < 2 ? 1 : Math.min(1, (P.turnRate - hs * 0.6) * dt);
          this.yaw += angDiff(this.yaw, desiredYaw) * Math.min(1, (hs < 2 ? 30 : P.turnRate) * dt);
          const sp = approach(hs, target, (hs < target ? P.accel : P.decel) * dt);
          const cx = Math.sin(this.yaw), cz = Math.cos(this.yaw);
          const nx = (v.x / (hs || 1)) * (1 - turn) + cx * turn, nz = (v.z / (hs || 1)) * (1 - turn) + cz * turn;
          const nl = Math.hypot(nx, nz) || 1;
          v.x = nx / nl * sp; v.z = nz / nl * sp;
        }
      } else {
        this.skid = false;
        const sp = approach(hs, 0, P.decel * dt * (hs > 8 ? 1.3 : 1));
        if (hs > 0.001) { v.x *= sp / hs; v.z *= sp / hs; } else { v.x = v.z = 0; }
      }
      // surface: ice is slippery (used by later worlds)
      if (b.ground?.surface === 'ice') { /* handled by world 4 */ }
    } else {
      this.coyote -= dt; this.airTime += dt; this.skid = false; this.crouch = false;
      if (this.state === 'ground') this.state = 'air';
      if (!poundActive && this.airLock <= 0 && this.jumpKind !== 'long') {
        // air control: steer, but never exceed current speed beyond run speed
        const cap = Math.max(hs, P.run * 0.75);
        v.x += wx * mag * P.airAccel * dt; v.z += wz * mag * P.airAccel * dt;
        const nh = Math.hypot(v.x, v.z);
        if (nh > cap) { v.x *= cap / nh; v.z *= cap / nh; }
        if (mag > 0.1) this.yaw += angDiff(this.yaw, Math.atan2(wx, wz)) * Math.min(1, 5 * dt);
      } else if (this.jumpKind === 'long' && mag > 0.1) {
        // long jump: gentle steering only
        const a = angDiff(Math.atan2(v.x, v.z), Math.atan2(wx, wz)) * Math.min(1, 1.5 * dt);
        const co = Math.cos(a), si = Math.sin(a), x = v.x, z = v.z;
        v.x = x * co + z * si; v.z = -x * si + z * co; this.yaw = Math.atan2(v.x, v.z);
      }
    }

    // ---- jumps ----
    const wantJump = this.buffer > 0;
    if (wantJump && this.poundT <= 0 && this.state !== 'pound') {
      if (b.grounded || this.coyote > 0) {
        this.doGroundJump(inp, hs, wx, wz, mag);
      } else if (this.state === 'wall' && this.wall) {
        const w = this.wall;
        v.x = w.nx * P.wallPush; v.z = w.nz * P.wallPush; v.y = P.wallJump;
        this.yaw = Math.atan2(w.nx, w.nz); this.airLock = 0.2; this.state = 'air'; this.jumpKind = 'wall';
        this.canDouble = true; this.canSpin = true; this.buffer = 0; this.flip = 0;
        g.sfx('walljump'); g.particles.dust(b.pos.clone().add(new THREE.Vector3(-w.nx * 0.4, 0.6, -w.nz * 0.4)), 5);
        this.squash = 1.25;
      } else if (this.canDouble && this.airTime > 0.06) {
        v.y = P.dJump; this.canDouble = false; this.buffer = 0; this.jumpKind = 'double';
        this.flip = TAU; this.flipDir = 1; this.flipSpeed = TAU / 0.42;
        if (mag > 0.1) { const sp = Math.max(this.hspeed(), target * 0.8); v.x = wx * sp; v.z = wz * sp; this.yaw = Math.atan2(wx, wz); }
        g.sfx('djump'); g.particles.ring(b.pos, 0xffffff); this.squash = 1.3;
      }
    }
    this.lastJumpHeld = inp.jump;

    // ---- ground pound ----
    if (inp.crouchP && !b.grounded && this.state !== 'pound' && this.state !== 'wall' && this.airTime > 0.08) {
      this.state = 'pound'; this.poundT = 0.28; v.set(0, 0, 0); this.flip = 0; this.jumpKind = 'pound';
      g.sfx('poundStart');
    }
    if (this.poundT > 0) { this.poundT -= dt; v.set(0, this.poundT > 0 ? 0.6 : -P.poundSpeed, 0); }

    // ---- spin (action) ----
    if (inp.actionP && this.spinCd <= 0 && this.state !== 'pound' && !this.crouch) {
      if (b.grounded) { this.spinT = 0.42; this.spinCd = 0.5; g.sfx('spin'); }
      else if (this.canSpin) { this.spinT = 0.42; this.spinCd = 0.5; this.canSpin = false; v.y = Math.max(v.y, 5.5); g.sfx('spin'); g.particles.ring(b.pos.clone().setY(b.pos.y + 0.5), 0xbff6ff); }
    }
    if (this.spinT > 0) this.spinT -= dt;

    // ---- gravity ----
    if (this.state !== 'pound') {
      let grav = v.y > 0 ? (inp.jump || this.jumpKind === 'long' || this.jumpKind === 'spring' ? P.gUp : P.gCut) : P.gFall;
      if (this.jumpKind === 'bloomed' && v.y > 0) grav = P.gUp;
      if (this.spinT > 0 && v.y < 0) grav *= 0.35;
      v.y -= grav * dt;
      let maxF = this.state === 'wall' ? 4.5 : P.maxFall;
      if (this.spinT > 0) maxF = Math.min(maxF, 3.5);
      if (v.y < -maxF) v.y = -maxF;
    }

    const prevVy = v.y;
    const wasGrounded = b.grounded;
    const info = phys.moveBody(b, dt);
    this.lastInfo = info;

    // wall slide detection
    if (!b.grounded && this.state !== 'pound') {
      const w = info.wall;
      if (w && w.top - b.pos.y > 0.9) {
        const into = wx * -w.nx + wz * -w.nz;
        if ((into > 0.3 || this.state === 'wall') && v.y < 2.5) {
          if (this.state !== 'wall') { this.canDouble = true; }
          this.state = 'wall'; this.wall = w; this.wallGrace = 0;
          this.yaw = Math.atan2(-w.nx, -w.nz);
          if (Math.random() < 0.25) g.particles.dust(b.pos.clone().add(new THREE.Vector3(-w.nx * 0.4, 0.8, -w.nz * 0.4)), 1);
        }
      } else if (this.state === 'wall') {
        this.wallGrace += dt;
        if (this.wallGrace > 0.12) { this.state = 'air'; this.wall = null; }
      }
      // keep gentle pressure against the wall so contact is stable without holding the stick
      if (this.state === 'wall' && this.wall) { v.x -= this.wall.nx * 1.5; v.z -= this.wall.nz * 1.5; }
    } else if (this.state === 'wall') { this.state = b.grounded ? 'ground' : 'air'; this.wall = null; }

    if (info.ceiling) { g.onHeadHit(info.ceiling); }
    if (info.landed) this.onLand(prevVy, info);
    if (b.grounded && b.ground && b.ground.owner?.onStand) b.ground.owner.onStand(this);
    if (b.grounded && !b.ground?.moving && !b.ground?.owner?.unsafe) this.lastSafe.copy(b.pos);
    if (!b.grounded && wasGrounded && this.jumpKind === 'none') this.jumpKind = 'fall';
  }

  doGroundJump(inp, hs, wx, wz, mag) {
    const b = this.body, v = b.vel, g = this.game;
    this.buffer = 0; this.coyote = 0; b.grounded = false; b.ground = null; this.state = 'air'; this.flip = 0;
    this.poundLand = 0;
    if (this.crouch && hs > 3.5) { // long jump
      const sp = Math.max(hs + 4, P.longJumpXZ);
      const dx = Math.sin(this.yaw), dz = Math.cos(this.yaw);
      v.x = dx * sp; v.z = dz * sp; v.y = P.longJumpY; this.jumpKind = 'long';
      g.sfx('longjump'); g.particles.dust(b.pos, 6); this.jumpChain = 0; return;
    }
    if (this.crouch) { // backflip
      const dx = Math.sin(this.yaw), dz = Math.cos(this.yaw);
      v.x = -dx * 3.2; v.z = -dz * 3.2; v.y = P.backflipY; this.jumpKind = 'backflip';
      this.flip = TAU; this.flipDir = -1; this.flipSpeed = TAU / 0.75; this.airLock = 0.25;
      g.sfx('jump3'); g.particles.dust(b.pos, 6); this.jumpChain = 0; return;
    }
    // chain: jump, higher jump, triple flip jump
    if (this.chainTimer > 0 && hs > 4.5) this.jumpChain = Math.min(this.jumpChain + 1, 2); else this.jumpChain = 0;
    if (this.jumpChain === 2 && hs < 6.5) this.jumpChain = 1;
    const n = this.jumpChain;
    v.y = P.jump[n];
    // a little extra height from speed keeps sprint jumps feeling powerful
    v.y += Math.min(1.2, hs * 0.08);
    this.jumpKind = n === 2 ? 'triple' : 'jump';
    if (n === 2) { this.flip = TAU; this.flipDir = 1; this.flipSpeed = TAU / 0.7; g.sfx('jump3'); g.particles.ring(b.pos, 0xfff3a0); }
    else g.sfx('jump', n);
    g.particles.dust(b.pos, 3 + n * 2);
    this.squash = 1.3;
  }

  onLand(prevVy, info) {
    const g = this.game, b = this.body;
    const impact = Math.min(1, -prevVy / 30);
    if (this.state === 'pound' || this.jumpKind === 'pound') {
      this.state = 'ground'; this.poundLand = 0.28; this.squash = 0.55;
      g.sfx('pound'); g.particles.ring(b.pos, 0xffffff, 1.6); g.particles.dust(b.pos, 12); g.shake(0.35);
      g.onPound(b.pos, b.ground);
    } else {
      this.squash = 1 - 0.35 * impact - 0.05;
      g.sfx('land', impact); if (impact > 0.3) g.particles.dust(b.pos, Math.round(4 + impact * 6));
    }
    // chain window for the next jump
    this.chainTimer = (this.jumpKind === 'jump' || this.jumpKind === 'triple') ? P.chainWindow : 0;
    if (this.jumpKind === 'triple') this.jumpChain = -1;
    if (this.jumpKind === 'long') { // keep some momentum, slide a little
      const v = b.vel; v.x *= 0.6; v.z *= 0.6;
    }
    this.jumpKind = 'none'; this.flip = 0; this.landT = 0;
  }

  // external impulses
  bounce(vy, kind = 'bounce') {
    const b = this.body; b.vel.y = vy; b.grounded = false; b.ground = null;
    this.state = 'air'; this.poundT = 0; this.jumpKind = kind; this.canDouble = true; this.canSpin = true;
    this.coyote = 0; this.squash = 1.35; this.flip = 0;
    if (kind === 'spring') { this.flip = TAU; this.flipDir = 1; this.flipSpeed = TAU / 0.9; }
  }
  hurt(fromX, fromZ) {
    if (this.invuln > 0 || this.victory || this.dead) return false;
    const b = this.body, dx = b.pos.x - fromX, dz = b.pos.z - fromZ, l = Math.hypot(dx, dz) || 1;
    b.vel.set(dx / l * 8, 9, dz / l * 8); b.grounded = false; b.ground = null;
    this.state = 'air'; this.poundT = 0; this.jumpKind = 'hurt'; this.hurtT = 0.9; this.invuln = 2.0; this.flip = 0;
    return true;
  }

  // ---------------- animation (per render frame) ----------------
  syncModel(dt) {
    const m = this.m, b = this.body, hs = this.hspeed();
    this.animT += dt;
    this.root.position.copy(b.pos);
    this.root.rotation.y = this.yaw;
    // squash spring
    const k = 220, d = 16;
    this.squashV += ((1 - this.squash) * k - this.squashV * d) * dt; this.squash += this.squashV * dt;
    let sy = this.squash, sxz = 1 / Math.sqrt(Math.max(0.3, sy));
    let pitch = 0, roll = 0, bodyY = 0.6, spinY = 0;
    const armL = m.arms[0], armR = m.arms[1], fL = m.feet[0], fR = m.feet[1];
    let aX = 0, aZ = 0.2, footSwing = 0, footLift = 0;
    const t = this.animT;

    if (this.flip > 0) this.flip = Math.max(0, this.flip - this.flipSpeed * dt);
    this.landT += dt;

    if (this.victory) {
      const vt = t - this.victoryStart;
      bodyY += Math.abs(Math.sin(vt * 5)) * 0.25; spinY = vt * 6 * Math.max(0, 1 - vt / 1.2);
      aZ = 2.6 + Math.sin(vt * 10) * 0.3; sy = 1 + Math.sin(vt * 10) * 0.05;
    } else if (this.dead) {
      pitch = -0.4; aZ = 2.4;
    } else if (this.state === 'pound') {
      if (this.poundT > 0) { pitch = (1 - this.poundT / 0.28) * TAU; sy = 0.85; }
      else { sy = 0.8; aZ = 1.2; aX = -0.5; }
      footLift = 0.25;
    } else if (this.poundLand > 0) {
      aZ = 1.4; footLift = 0;
    } else if (this.state === 'wall') {
      roll = 0; pitch = -0.15; aZ = 2.3; aX = -0.6; footSwing = 0.2;
    } else if (!b.grounded) {
      const up = b.vel.y > 0;
      if (this.jumpKind === 'long') { pitch = 1.25; aZ = 0.3; aX = -2.6; footSwing = -0.2; }
      else if (this.jumpKind === 'hurt') { pitch = -0.5; aZ = 1.8; }
      else { aZ = up ? 2.4 : 1.4; aX = up ? -0.4 : 0.2; footSwing = up ? 0.35 : -0.1; footLift = up ? 0.12 : 0.05; if (up) sy = Math.max(sy, 1.06); }
      if (this.flip > 0) pitch = this.flipDir * (TAU - this.flip);
      if (this.jumpKind === 'triple' && this.flip > 0) { pitch = 0; spinY = (TAU - this.flip) * 1; roll = 0; }
    } else if (this.crouch) {
      sy = Math.min(sy, 0.72); aZ = 0.5; footSwing = 0;
    } else if (this.skid) {
      pitch = -0.45; aZ = 1.6; footSwing = 0.4;
    } else if (hs > 0.3) {
      const freq = 4 + hs * 1.15; this.stepT += dt * freq;
      const s = Math.sin(this.stepT), amp = Math.min(1, hs / P.run);
      footSwing = s * 0.42 * amp; footLift = Math.max(0, Math.cos(this.stepT)) * 0.15 * amp;
      bodyY += Math.abs(s) * 0.07 * amp; pitch = 0.08 + hs * 0.022; roll = s * 0.06 * amp;
      aX = -s * 1.1 * amp; aZ = 0.35 + amp * 0.2;
      const st = Math.floor(this.stepT / Math.PI);
      if (st !== this.lastStep) { this.lastStep = st; if (hs > 4) this.game.sfx('step'); if (hs > 10 && Math.random() < 0.4) this.game.particles.dust(b.pos, 1); }
    } else {
      bodyY += Math.sin(t * 3) * 0.02; aZ = 0.25 + Math.sin(t * 3) * 0.05;
      sy *= 1 + Math.sin(t * 3) * 0.015;
    }
    if (this.spinT > 0) { spinY += (1 - this.spinT / 0.42) * TAU * 2; aZ = 1.5; }

    m.body.position.y = bodyY * (0.75 + 0.25 * sy);
    m.body.scale.set(sxz, sy, sxz);
    m.body.rotation.set(pitch, spinY, roll, 'YXZ');
    armL.rotation.set(aX, 0, -aZ); armR.rotation.set(-aX * (hs > 0.3 && b.grounded ? 1 : -1), 0, aZ);
    fL.position.set(-0.2, 0.12 + footLift * (footSwing > 0 ? 1 : 0.3), footSwing * 0.6);
    fR.position.set(0.2, 0.12 + footLift * (footSwing < 0 ? 1 : 0.3), -footSwing * 0.6);
    if (!b.grounded && this.flip > 0) { fL.position.y = fR.position.y = 0.35; }
    // leaves flutter with speed and vertical motion
    const flutter = Math.sin(t * (8 + hs)) * (0.1 + hs * 0.02) - Math.max(-0.5, Math.min(0.5, b.vel.y * 0.04));
    m.leaves[0].rotation.z = flutter; m.leaves[1].rotation.z = -flutter;
    m.sprout.rotation.x = -hs * 0.03;
    m.tail.rotation.x = 0.3 + Math.min(0.9, hs * 0.08) + Math.sin(t * 12) * 0.12 * Math.min(1, hs / 4);
    m.tail.rotation.y = Math.sin(t * 7) * 0.2;
    // blinking
    this.blink -= dt; if (this.blink < -0.12) this.blink = 2 + Math.random() * 3;
    m.face.scale.y = this.blink < 0 ? 0.15 : 1;
    // invulnerability flicker
    this.root.visible = !(this.invuln > 0 && !this.victory && Math.floor(this.invuln * 14) % 2 === 0);
  }

  startVictory() { this.victory = true; this.victoryStart = this.animT; this.state = 'ground'; this.flip = 0; this.spinT = 0; }
}
