// Lightweight collision world for a platformer.
// Every solid is a vertical prism: an oriented box (yaw only), a cylinder or a ramp
// (a box whose top rises along its local +z). The player and enemies are vertical cylinders.

export class Collider {
  constructor(type, o) {
    this.type = type;            // 'box' | 'cyl' | 'ramp'
    this.x = o.x || 0;
    this.z = o.z || 0;
    this.yaw = o.yaw || 0;
    this.bottom = o.bottom;
    this.top = o.top;
    this.top0 = o.top0 ?? o.top; // ramp low edge (local z = -hz)
    this.hx = o.hx || 0;
    this.hz = o.hz || 0;
    this.r = o.r || 0;
    this.surface = o.surface || 'grass'; // grass | stone | wood | cloud | ice
    this.enabled = true;
    this.solid = true;           // false = walk-through (only used for triggers)
    this.owner = o.owner || null; // game object for callbacks (onLand / onHeadHit / onPound)
    this.camBlock = o.camBlock ?? true;
    // previous transform, for carrying riders
    this.px = this.x; this.pz = this.z; this.pyaw = this.yaw; this.ptop = this.top;
    this.moving = false;
  }
  savePrev() { this.px = this.x; this.pz = this.z; this.pyaw = this.yaw; this.ptop = this.top; }
}

const tmp = { lx: 0, lz: 0 };
function toLocal(c, x, z, yaw = c.yaw, cx = c.x, cz = c.z) {
  const dx = x - cx, dz = z - cz, co = Math.cos(yaw), si = Math.sin(yaw);
  tmp.lx = dx * co - dz * si;
  tmp.lz = dx * si + dz * co;
  return tmp;
}

export function topAt(c, x, z) {
  if (c.type !== 'ramp') return c.top;
  const l = toLocal(c, x, z);
  const t = (Math.max(-c.hz, Math.min(c.hz, l.lz)) + c.hz) / (2 * c.hz);
  return c.top0 + (c.top - c.top0) * t;
}

// Horizontal overlap of a circle (x,z,r) with the collider footprint.
// Returns null or { nx, nz, pen } with the push-out normal in world space.
const hit = { nx: 0, nz: 0, pen: 0 };
export function overlapXZ(c, x, z, r) {
  if (c.type === 'cyl') {
    const dx = x - c.x, dz = z - c.z, d2 = dx * dx + dz * dz, R = c.r + r;
    if (d2 >= R * R) return null;
    const d = Math.sqrt(d2);
    if (d < 1e-6) { hit.nx = 0; hit.nz = 1; } else { hit.nx = dx / d; hit.nz = dz / d; }
    hit.pen = R - d;
    return hit;
  }
  const l = toLocal(c, x, z);
  const cx = Math.max(-c.hx, Math.min(c.hx, l.lx));
  const cz = Math.max(-c.hz, Math.min(c.hz, l.lz));
  let ex = l.lx - cx, ez = l.lz - cz;
  const d2 = ex * ex + ez * ez;
  if (d2 >= r * r) return null;
  let nlx, nlz, pen;
  if (d2 > 1e-10) {
    const d = Math.sqrt(d2); nlx = ex / d; nlz = ez / d; pen = r - d;
  } else {
    const px = c.hx - Math.abs(l.lx), pz = c.hz - Math.abs(l.lz);
    if (px < pz) { nlx = Math.sign(l.lx) || 1; nlz = 0; pen = px + r; }
    else { nlx = 0; nlz = Math.sign(l.lz) || 1; pen = pz + r; }
  }
  // local -> world (inverse rotation)
  const co = Math.cos(c.yaw), si = Math.sin(c.yaw);
  hit.nx = nlx * co + nlz * si;
  hit.nz = -nlx * si + nlz * co;
  hit.pen = pen;
  return hit;
}

export class PhysicsWorld {
  constructor() { this.colliders = []; }
  add(type, o) { const c = new Collider(type, o); this.colliders.push(c); return c; }
  remove(c) { const i = this.colliders.indexOf(c); if (i >= 0) this.colliders.splice(i, 1); }
  clear() { this.colliders.length = 0; }

  // Highest walkable surface under (x,z) not above maxY. Returns { y, c } or null.
  groundAt(x, z, maxY = Infinity, r = 0.05) {
    let best = -Infinity, bc = null;
    for (const c of this.colliders) {
      if (!c.enabled || !c.solid) continue;
      if (!overlapXZ(c, x, z, r)) continue;
      const t = topAt(c, x, z);
      if (t <= maxY && t > best) { best = t; bc = c; }
    }
    return bc ? { y: best, c: bc } : null;
  }

  // Move a vertical cylinder body. body: {pos:{x,y,z}, vel:{x,y,z}, r, h, grounded, ground}
  // opts: { step, snap, footR }. Returns info about walls / ceilings hit.
  moveBody(body, dt, opts = {}) {
    const step = opts.step ?? 0.42, snap = opts.snap ?? 0.3, footR = opts.footR ?? body.r * 0.65;
    const p = body.pos, v = body.vel, cols = this.colliders;
    const info = { wall: null, ceiling: null, landed: false };

    // ---- horizontal ----
    p.x += v.x * dt; p.z += v.z * dt;
    for (let pass = 0; pass < 2; pass++) {
      for (const c of cols) {
        if (!c.enabled || !c.solid) continue;
        if (p.y + body.h <= c.bottom + 0.02) continue;
        if (p.y >= c.top - 0.001 && c.type !== 'ramp') continue;
        const o = overlapXZ(c, p.x, p.z, body.r);
        if (!o) continue;
        const t = topAt(c, p.x, p.z);
        if (p.y >= t - 0.001) continue;
        if (body.grounded && t - p.y <= step && v.y <= 0.01) {
          // step up onto it if the foot fits on top
          if (overlapXZ(c, p.x, p.z, footR)) { p.y = t; continue; }
          continue; // only the shoulder touches the edge: slide along it
        }
        const nx = o.nx, nz = o.nz;
        p.x += nx * o.pen; p.z += nz * o.pen;
        const vn = v.x * nx + v.z * nz;
        if (vn < 0) { v.x -= vn * nx; v.z -= vn * nz; }
        if (!info.wall || o.pen > info.wall.pen) info.wall = { nx, nz, pen: o.pen, c, top: t };
      }
    }

    // ---- vertical ----
    const prevY = p.y;
    p.y += v.y * dt;
    const wasG = body.grounded;
    let best = -Infinity, bc = null;
    for (const c of cols) {
      if (!c.enabled || !c.solid) continue;
      if (!overlapXZ(c, p.x, p.z, footR)) continue;
      const t = topAt(c, p.x, p.z);
      const upTol = 0.02 + (wasG ? step : 0);
      const downTol = (wasG && v.y <= 0) ? snap : 0;
      if (t <= prevY + upTol && t >= p.y - downTol && t > best) { best = t; bc = c; }
    }
    if (bc && v.y <= 0) {
      p.y = best; if (!wasG) info.landed = true; info.landVel = v.y;
      v.y = 0; body.grounded = true; body.ground = bc;
    } else {
      body.grounded = false; body.ground = null;
    }
    if (v.y > 0) {
      for (const c of cols) {
        if (!c.enabled || !c.solid) continue;
        if (prevY + body.h > c.bottom + 0.02 || p.y + body.h <= c.bottom) continue;
        if (!overlapXZ(c, p.x, p.z, body.r * 0.6)) continue;
        p.y = c.bottom - body.h; v.y = 0; info.ceiling = c; break;
      }
    }
    return info;
  }

  // Carry a body standing on a moving collider (translation, rotation and lift).
  carry(body) {
    const c = body.ground;
    if (!c || !c.moving || !c.enabled) return 0;
    const l = toLocal(c, body.pos.x, body.pos.z, c.pyaw, c.px, c.pz);
    const co = Math.cos(c.yaw), si = Math.sin(c.yaw);
    body.pos.x = c.x + l.lx * co + l.lz * si;
    body.pos.z = c.z - l.lx * si + l.lz * co;
    body.pos.y += c.top - c.ptop;
    return c.yaw - c.pyaw;
  }

  // Ray (origin o, unit dir d, length len) against camera-blocking colliders. Returns hit distance.
  raycast(o, d, len) {
    let best = len;
    for (const c of this.colliders) {
      if (!c.enabled || !c.camBlock) continue;
      const t = rayCollider(c, o, d, best);
      if (t !== null && t < best) best = t;
    }
    return best;
  }
}

function rayCollider(c, o, d, maxT) {
  let t0 = 0, t1 = maxT;
  // vertical slab
  if (Math.abs(d.y) < 1e-8) { if (o.y < c.bottom || o.y > c.top) return null; }
  else {
    let a = (c.bottom - o.y) / d.y, b = (c.top - o.y) / d.y;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  if (c.type === 'cyl') {
    const ox = o.x - c.x, oz = o.z - c.z;
    const A = d.x * d.x + d.z * d.z, B = 2 * (ox * d.x + oz * d.z), C = ox * ox + oz * oz - c.r * c.r;
    if (A < 1e-10) { if (C > 0) return null; }
    else {
      const disc = B * B - 4 * A * C;
      if (disc < 0) return null;
      const s = Math.sqrt(disc), a = (-B - s) / (2 * A), b = (-B + s) / (2 * A);
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    }
  } else {
    const co = Math.cos(c.yaw), si = Math.sin(c.yaw);
    const dx = o.x - c.x, dz = o.z - c.z;
    const lox = dx * co - dz * si, loz = dx * si + dz * co;
    const ldx = d.x * co - d.z * si, ldz = d.x * si + d.z * co;
    for (const [lo, ld, h] of [[lox, ldx, c.hx], [loz, ldz, c.hz]]) {
      if (Math.abs(ld) < 1e-8) { if (lo < -h || lo > h) return null; continue; }
      let a = (-h - lo) / ld, b = (h - lo) / ld;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    }
  }
  if (t0 > t1) return null;
  return t0 > 0 ? t0 : null; // origin inside: ignore
}
