// Third-person platformer camera: lazy follow, vertical anchoring, look-ahead, collision, shake, cinematics.
import * as THREE from '../../vendor/three.module.min.js';

const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class GameCamera {
  constructor(cam) {
    this.cam = cam;
    this.yaw = 0; this.pitch = 0.36; this.dist = 8.5; this.userDist = 8.5;
    this.target = new THREE.Vector3(); this.anchorY = 0;
    this.manualT = 10; this.shakeT = 0; this.resetT = 0; this.resetYaw = 0;
    this.mode = 'follow'; this.cineT = 0;
    this.tmpO = new THREE.Vector3(); this.tmpD = new THREE.Vector3();
    this.settings = { distance: 1, autoFollow: true };
  }

  snap(player) {
    this.yaw = player.yaw + Math.PI; this.pitch = 0.36;
    this.anchorY = player.pos.y;
    this.target.set(player.pos.x, player.pos.y + 1.4, player.pos.z);
    this.resetT = 0;
  }
  reset(player) { this.resetT = 0.35; this.resetYaw = player.yaw + Math.PI; this.manualT = 0; }
  shake(a) { this.shakeT = Math.max(this.shakeT, a); }

  update(dt, player, inp, phys) {
    const p = player.pos, v = player.vel;
    if (this.mode === 'victory') return this.updateOrbit(dt, p);
    if (this.mode === 'intro') return this.updateIntro(dt, player, phys);

    // manual control
    if (inp && (Math.abs(inp.camX) > 0.0001 || Math.abs(inp.camY) > 0.0001)) {
      this.yaw -= inp.camX; this.pitch = Math.max(-0.25, Math.min(1.25, this.pitch + inp.camY));
      this.manualT = 0; this.resetT = 0;
    } else this.manualT += dt;
    if (inp?.zoom) this.userDist = Math.max(4.5, Math.min(14, this.userDist + inp.zoom * 0.8));

    if (this.resetT > 0) {
      this.resetT -= dt;
      this.yaw += angDiff(this.yaw, this.resetYaw) * Math.min(1, 14 * dt);
      this.pitch += (0.36 - this.pitch) * Math.min(1, 10 * dt);
    } else if (this.settings.autoFollow && this.manualT > 0.9) {
      // gently swing behind the direction of travel (only the sideways part, never a whip-around)
      const hs = Math.hypot(v.x, v.z);
      if (hs > 2 && player.body.grounded !== undefined) {
        const camFx = -Math.sin(this.yaw), camFz = -Math.cos(this.yaw);
        const lateral = (v.x * Math.cos(this.yaw) - v.z * Math.sin(this.yaw)) / hs; // -1..1
        const toward = (v.x * camFx + v.z * camFz) / hs;
        if (toward > -0.6) this.yaw -= lateral * Math.min(1, hs / 12) * 0.9 * dt;
      }
      this.pitch += (0.36 - this.pitch) * Math.min(1, 0.6 * dt);
    }

    // vertical anchoring: don't bob with every jump
    if (player.body.grounded || player.state === 'wall') this.anchorY += (p.y - this.anchorY) * Math.min(1, 8 * dt);
    else {
      if (p.y < this.anchorY - 0.3) this.anchorY += (p.y - this.anchorY) * Math.min(1, 10 * dt);
      else if (p.y > this.anchorY + 3.2) this.anchorY += (p.y - 3.2 - this.anchorY) * Math.min(1, 6 * dt);
    }
    const lookAhead = 0.22;
    const tx = p.x + v.x * lookAhead, tz = p.z + v.z * lookAhead, ty = this.anchorY + 1.4 + (p.y - this.anchorY) * 0.35;
    const k = Math.min(1, 9 * dt);
    this.target.x += (tx - this.target.x) * k; this.target.z += (tz - this.target.z) * k;
    this.target.y += (ty - this.target.y) * Math.min(1, 7 * dt);
    this.place(phys, dt);
  }

  place(phys, dt) {
    const want = this.userDist * this.settings.distance;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const d = this.tmpD.set(Math.sin(this.yaw) * cp, sp, Math.cos(this.yaw) * cp).normalize();
    // collision: pull in when level geometry is between the player and the camera
    let dist = want;
    if (phys) {
      const hit = phys.raycast(this.target, d, want + 0.4);
      if (hit < want + 0.4) dist = Math.max(1.6, hit - 0.45);
    }
    // ease out again slowly, pull in fast
    this.dist += (dist - this.dist) * Math.min(1, (dist < this.dist ? 18 : 3) * dt);
    const o = this.tmpO.copy(this.target).addScaledVector(d, this.dist);
    if (this.shakeT > 0) {
      this.shakeT = Math.max(0, this.shakeT - dt * 1.6);
      const s = this.shakeT * this.shakeT * 0.6;
      o.x += (Math.random() - .5) * s; o.y += (Math.random() - .5) * s; o.z += (Math.random() - .5) * s;
    }
    this.cam.position.copy(o);
    this.cam.lookAt(this.target);
  }

  startIntro(from, player) {
    this.mode = 'intro'; this.cineT = 0; this.introFrom = from.clone(); this.snap(player);
  }
  updateIntro(dt, player, phys) {
    this.cineT += dt;
    const t = Math.min(1, this.cineT / 2.6), e = t * t * (3 - 2 * t);
    this.place(phys, dt);
    const end = this.cam.position.clone();
    this.cam.position.lerpVectors(this.introFrom, end, e);
    const look = this.target.clone(); look.y += (1 - e) * -2;
    this.cam.lookAt(look);
    if (t >= 1) this.mode = 'follow';
  }
  skipIntro() { if (this.mode === 'intro') this.cineT = 99; }

  startVictory(center) { this.mode = 'victory'; this.cineT = 0; this.orbitC = center.clone(); this.orbitYaw = this.yaw; }
  updateOrbit(dt, p) {
    this.cineT += dt;
    this.orbitYaw += dt * 0.5;
    const r = 6 - Math.min(1.5, this.cineT * 0.6);
    const c = this.orbitC;
    this.cam.position.set(c.x + Math.sin(this.orbitYaw) * r, c.y + 2.2, c.z + Math.cos(this.orbitYaw) * r);
    this.cam.lookAt(p.x, p.y + 1.0, p.z);
  }
}
