// Pooled particle effects drawn with a single InstancedMesh (one draw call).
import * as THREE from '../../vendor/three.module.min.js';

const MAX = 320;
export class Particles {
  constructor(scene) {
    const geo = new THREE.IcosahedronGeometry(0.5, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new THREE.Color());
    scene.add(this.mesh);
    this.p = [];
    for (let i = 0; i < MAX; i++) this.p.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 1, g: 0, drag: 0, grow: 0 });
    this.next = 0; this.m = new THREE.Matrix4(); this.c = new THREE.Color(); this.q = new THREE.Quaternion();
    this.dummyS = new THREE.Vector3(); this.dummyP = new THREE.Vector3();
    for (let i = 0; i < MAX; i++) { this.m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, this.m); }
  }
  spawn(x, y, z, vx, vy, vz, size, color, life, g = 0, drag = 2, grow = 0) {
    const i = this.next; this.next = (this.next + 1) % MAX;
    Object.assign(this.p[i], { life, max: life, x, y, z, vx, vy, vz, s: size, g, drag, grow });
    this.mesh.setColorAt(i, this.c.set(color));
    this.mesh.instanceColor.needsUpdate = true;
  }
  dust(pos, n = 4) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, sp = 1 + Math.random() * 2.5;
      this.spawn(pos.x + Math.cos(a) * 0.3, pos.y + 0.1, pos.z + Math.sin(a) * 0.3, Math.cos(a) * sp, 0.6 + Math.random() * 1.2, Math.sin(a) * sp, 0.22 + Math.random() * 0.2, 0xf5efe0, 0.45 + Math.random() * 0.25, -1, 4, 0.6);
    }
  }
  ring(pos, color = 0xffffff, scale = 1) {
    for (let k = 0; k < 14; k++) {
      const a = k / 14 * 6.283, sp = 5 * scale;
      this.spawn(pos.x, pos.y + 0.2, pos.z, Math.cos(a) * sp, 0.3, Math.sin(a) * sp, 0.18 * scale, color, 0.35, 0, 6, -0.3);
    }
  }
  sparkle(pos, color = 0x7ff3ff, n = 10, speed = 4) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, b = Math.random() * 3.14 - 1.57, sp = speed * (0.5 + Math.random() * 0.7);
      this.spawn(pos.x, pos.y, pos.z, Math.cos(a) * Math.cos(b) * sp, Math.abs(Math.sin(b)) * sp + 1.5, Math.sin(a) * Math.cos(b) * sp, 0.12 + Math.random() * 0.1, color, 0.5 + Math.random() * 0.3, 6, 2.5, -0.15);
    }
  }
  poof(pos, color = 0xffffff, n = 12) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, sp = 1.5 + Math.random() * 2.5;
      this.spawn(pos.x, pos.y + 0.4, pos.z, Math.cos(a) * sp, 1 + Math.random() * 2.5, Math.sin(a) * sp, 0.35 + Math.random() * 0.25, color, 0.5 + Math.random() * 0.3, 0, 4, 0.5);
    }
  }
  confetti(pos, n = 60) {
    const cols = [0xff6fb0, 0xffd84a, 0x5fe8ff, 0x8cff5a, 0xff7a3d, 0xb28cff];
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, sp = 2 + Math.random() * 6;
      this.spawn(pos.x, pos.y + 2, pos.z, Math.cos(a) * sp, 6 + Math.random() * 8, Math.sin(a) * sp, 0.12 + Math.random() * 0.1, cols[k % cols.length], 1.6 + Math.random(), 9, 1, 0);
    }
  }
  update(dt) {
    const m = this.m, S = this.dummyS, Pp = this.dummyP;
    let any = false;
    for (let i = 0; i < MAX; i++) {
      const p = this.p[i];
      if (p.life <= 0) continue;
      any = true;
      p.life -= dt;
      const k = Math.max(0, 1 - p.drag * dt);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const t = Math.max(0, p.life / p.max);
      const s = p.life <= 0 ? 0 : p.s * (1 + p.grow * (1 - t)) * Math.min(1, t * 3);
      m.compose(Pp.set(p.x, p.y, p.z), this.q, S.set(s, s, s));
      this.mesh.setMatrixAt(i, m);
    }
    if (any || this.wasAny) this.mesh.instanceMatrix.needsUpdate = true;
    this.wasAny = any;
  }
  clear() { for (const p of this.p) p.life = 0.0001; }
}
