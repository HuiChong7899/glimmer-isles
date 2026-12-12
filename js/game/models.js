// Procedural, toon-shaded models. Everything is built from code so the game needs no asset files.
import * as THREE from '../../vendor/three.module.min.js';

// ---------- materials ----------
const grad = (() => {
  const d = new Uint8Array([90, 160, 225, 255]);
  const t = new THREE.DataTexture(d, d.length, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();
const matCache = new Map();
export function toon(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshToonMaterial({ color, gradientMap: grad, ...opts });
  matCache.set(key, m); return m;
}
export const vcolToon = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: grad });
export const vcolFlat = vcolToon;
const outlineMat = new THREE.MeshBasicMaterial({ color: 0x1d1530, side: THREE.BackSide });

export function mesh(geo, mat, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(geo, typeof mat === 'number' || typeof mat === 'string' ? toon(mat) : mat);
  m.position.set(x, y, z); m.castShadow = true;
  if (parent) parent.add(m);
  return m;
}
function outline(m, s = 1.07) {
  const o = new THREE.Mesh(m.geometry, outlineMat);
  o.scale.setScalar(s); o.castShadow = false; m.add(o); return o;
}

// ---------- geometry merging ----------
// parts: [{ geo, color (hex or function(pos)->THREE.Color), matrix }]
export function mergeParts(parts) {
  let total = 0;
  for (const p of parts) total += p.geo.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  const idx = [];
  let off = 0;
  const v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color(), nm = new THREE.Matrix3();
  for (const p of parts) {
    const g = p.geo, m = p.matrix || new THREE.Matrix4();
    nm.getNormalMatrix(m);
    const P = g.attributes.position, Nn = g.attributes.normal;
    const fixed = typeof p.color === 'function' ? null : new THREE.Color(p.color);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m);
      n.fromBufferAttribute(Nn, i).applyMatrix3(nm).normalize();
      const k = (off + i) * 3;
      pos[k] = v.x; pos[k + 1] = v.y; pos[k + 2] = v.z;
      nor[k] = n.x; nor[k + 1] = n.y; nor[k + 2] = n.z;
      const cc = fixed || p.color(v, n, c);
      col[k] = cc.r; col[k + 1] = cc.g; col[k + 2] = cc.b;
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    else for (let i = 0; i < P.count; i++) idx.push(i + off);
    off += P.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(idx);
  out.computeBoundingSphere();
  return out;
}
export const M4 = (x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) => {
  const m = new THREE.Matrix4();
  m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  return m;
};

// deterministic pseudo random
export function rng(seed = 1) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function jitter(geo, amt, seed = 3) {
  const r = rng(seed), P = geo.attributes.position, map = new Map();
  for (let i = 0; i < P.count; i++) {
    const k = `${P.getX(i).toFixed(3)},${P.getY(i).toFixed(3)},${P.getZ(i).toFixed(3)}`;
    if (!map.has(k)) map.set(k, [(r() - .5) * amt, (r() - .5) * amt, (r() - .5) * amt]);
    const j = map.get(k);
    P.setXYZ(i, P.getX(i) + j[0], P.getY(i) + j[1], P.getZ(i) + j[2]);
  }
  // faceted look: split vertices so every face gets its own normal
  const flat = geo.index ? geo.toNonIndexed() : geo;
  flat.computeVertexNormals(); return flat;
}

// ---------- terrain pieces (return parts for merging) ----------
const C = (h) => new THREE.Color(h);
export function islandParts(x, z, r, top, depth = 6, seed = 1, palette = {}) {
  const grass = palette.grass || 0x6fd34a, grass2 = palette.grass2 || 0x4fb53a;
  const dirt = palette.dirt || 0xb07a4a, dirt2 = palette.dirt2 || 0x8a5a36;
  const seg = Math.max(14, Math.min(40, Math.round(r * 3)));
  const parts = [];
  const lip = new THREE.CylinderGeometry(r + 0.18, r + 0.05, 0.6, seg, 1);
  parts.push({ geo: lip, matrix: M4(x, top - 0.3, z), color: (v, n) => n.y > 0.5 ? C(grass) : C(grass2) });
  const under = jitter(new THREE.CylinderGeometry(r * 0.98, r * 0.32, depth, seg, 4), Math.min(0.9, r * 0.08), seed);
  parts.push({ geo: under, matrix: M4(x, top - 0.6 - depth / 2, z), color: (v) => {
    const t = (top - v.y) / depth; const band = Math.floor(t * 5) % 2;
    return C(band ? dirt2 : dirt).lerp(C(0x5e3d28), t * 0.6);
  } });
  return parts;
}
export function boxParts(x, y, z, w, h, d, top = 0x6fd34a, side = 0xc99a63, yaw = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  return [{ geo: g, matrix: M4(x, y + h / 2, z, yaw), color: (v, n) => n.y > 0.5 ? C(top) : C(side) }];
}
export function treeParts(x, y, z, s = 1, seed = 1, kind = 0) {
  const r = rng(seed), parts = [];
  const trunk = new THREE.CylinderGeometry(0.18 * s, 0.3 * s, 2.2 * s, 7);
  parts.push({ geo: trunk, matrix: M4(x, y + 1.1 * s, z), color: 0x8b5a3c });
  const cols = kind ? [0x2f9e5a, 0x3fb86a, 0x56cc7b] : [0x46b83a, 0x5fd04a, 0x7be35c];
  const blobs = kind ? 3 : 4;
  for (let i = 0; i < blobs; i++) {
    const g = jitter(new THREE.IcosahedronGeometry((kind ? 1.25 - i * 0.28 : 0.95) * s, 1), 0.18 * s, seed + i);
    const a = r() * 6.28, d = kind ? 0 : 0.55 * s;
    const yy = kind ? (2.2 + i * 0.85) * s : (2.6 + (i === 0 ? 0.6 : 0)) * s;
    parts.push({ geo: g, matrix: M4(x + (i ? Math.cos(a) * d : 0), y + yy, z + (i ? Math.sin(a) * d : 0), 0, 1, kind ? 0.8 : 0.9), color: cols[i % 3] });
  }
  return parts;
}
export function bushParts(x, y, z, s = 1, seed = 2, color = 0x4fc23f) {
  const r = rng(seed), parts = [];
  for (let i = 0; i < 3; i++) {
    const g = jitter(new THREE.IcosahedronGeometry(0.6 * s * (1 - i * 0.15), 1), 0.12 * s, seed + i);
    parts.push({ geo: g, matrix: M4(x + (i - 1) * 0.55 * s, y + 0.4 * s, z + (r() - .5) * 0.4 * s, 0, 1, 0.8), color: i === 1 ? color : C(color).multiplyScalar(0.85) });
  }
  return parts;
}
const stemGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.4, 3, 1, true);
const petalGeo = new THREE.CylinderGeometry(0.17, 0.12, 0.05, 5);
const centreGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.07, 5);
export function flowerParts(x, y, z, color, seed = 1) {
  // low-poly flower (~30 triangles): stem, five-sided petal disc, centre
  return [
    { geo: stemGeo, matrix: M4(x, y + 0.2, z), color: 0x3c9a35 },
    { geo: petalGeo, matrix: M4(x, y + 0.42, z, seed), color },
    { geo: centreGeo, matrix: M4(x, y + 0.45, z, seed), color: 0xffe14d },
  ];
}
export function rockParts(x, y, z, s = 1, seed = 5, color = 0xb9b3c9) {
  const g = jitter(new THREE.DodecahedronGeometry(0.6 * s, 0), 0.25 * s, seed);
  return [{ geo: g, matrix: M4(x, y + 0.3 * s, z, seed, 1, 0.7), color }];
}
export function houseParts(x, y, z, yaw = 0, wall = 0xfff1d6, roof = 0xe2574c, s = 1) {
  const parts = [];
  parts.push({ geo: new THREE.BoxGeometry(2.6 * s, 2.2 * s, 2.4 * s), matrix: M4(x, y + 1.1 * s, z, yaw), color: wall });
  const rg = new THREE.CylinderGeometry(0.01, 2.2 * s, 1.6 * s, 4, 1);
  parts.push({ geo: rg, matrix: M4(x, y + 3.0 * s, z, yaw + Math.PI / 4, 1, 1, 1.0), color: roof });
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  parts.push({ geo: new THREE.BoxGeometry(0.7 * s, 1.2 * s, 0.1), matrix: M4(x + fx * 1.21 * s, y + 0.6 * s, z + fz * 1.21 * s, yaw), color: 0x8b5a3c });
  for (const side of [-1, 1]) {
    const px = x + fx * 1.21 * s + Math.cos(yaw) * side * 0.85 * s, pz = z + fz * 1.21 * s - Math.sin(yaw) * side * 0.85 * s;
    parts.push({ geo: new THREE.BoxGeometry(0.5 * s, 0.5 * s, 0.1), matrix: M4(px, y + 1.4 * s, pz, yaw), color: 0x7fd3ff });
  }
  return parts;
}
export function fenceParts(x1, z1, x2, z2, y) {
  const parts = [], len = Math.hypot(x2 - x1, z2 - z1), n = Math.max(2, Math.round(len / 1.2)), yaw = Math.atan2(x2 - x1, z2 - z1);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    parts.push({ geo: new THREE.BoxGeometry(0.16, 0.8, 0.16), matrix: M4(x1 + (x2 - x1) * t, y + 0.4, z1 + (z2 - z1) * t), color: 0xfff6e8 });
  }
  for (const h of [0.35, 0.62]) parts.push({ geo: new THREE.BoxGeometry(0.08, 0.1, len), matrix: M4((x1 + x2) / 2, y + h, (z1 + z2) / 2, yaw), color: 0xfff6e8 });
  return parts;
}

// ---------- canvas textures ----------
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export const crateTex = () => canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#d99a4e'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#c4843d'; for (let i = 0; i < 4; i++) g.fillRect(0, i * 32 + 14, w, 4);
  g.strokeStyle = '#7a4a22'; g.lineWidth = 12; g.strokeRect(6, 6, w - 12, h - 12);
  g.lineWidth = 10; g.beginPath(); g.moveTo(10, 10); g.lineTo(w - 10, h - 10); g.stroke();
  g.fillStyle = '#5fe0ff'; g.beginPath(); g.arc(w / 2, h / 2, 14, 0, 7); g.fill();
  g.fillStyle = '#ffffffaa'; g.beginPath(); g.arc(w / 2 - 4, h / 2 - 4, 5, 0, 7); g.fill();
});
export function textSprite(text, color = '#fff', size = 64, stroke = '#2a1a40') {
  const t = canvasTex(256, 128, (g, w, h) => {
    g.font = `900 ${size}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 12; g.strokeStyle = stroke; g.strokeText(text, w / 2, h / 2); g.fillStyle = color; g.fillText(text, w / 2, h / 2);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(2, 1, 1); s.renderOrder = 10; return s;
}

// ---------- characters ----------
const eyeGeo = { w: new THREE.SphereGeometry(0.11, 12, 8), p: new THREE.SphereGeometry(0.068, 10, 6), h: new THREE.SphereGeometry(0.024, 6, 4) };
const eyeMat = { w: toon(0xffffff), p: toon(0x1b1430), h: new THREE.MeshBasicMaterial({ color: 0xffffff }) };
function eye(parent, x, y, z, s = 1, angry = 0) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); parent.add(g);
  const w = new THREE.Mesh(eyeGeo.w, eyeMat.w); w.scale.set(0.8, 1.15, 0.6); g.add(w);
  const p = new THREE.Mesh(eyeGeo.p, eyeMat.p); p.position.set(0, -0.01, 0.05); p.scale.set(0.8, 1.1, 0.6); g.add(p);
  const h = new THREE.Mesh(eyeGeo.h, eyeMat.h); h.position.set(0.022, 0.035, 0.09); g.add(h);
  if (angry) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.05), toon(0x2a1a20)); b.position.set(0, 0.13, 0.05);
    b.rotation.z = angry * (x > 0 ? 1 : -1) * 0.5; g.add(b);
  }
  return g;
}

// Pip: a round sprout spirit with a leaf crown and a sunset scarf.
export function buildHero() {
  const root = new THREE.Group();
  const body = new THREE.Group(); body.position.y = 0.6; root.add(body);
  const bodyM = mesh(new THREE.SphereGeometry(0.5, 28, 20), 0x5ad6b8, 0, 0, 0, body); bodyM.scale.set(1, 0.95, 0.95); outline(bodyM, 1.05);
  mesh(new THREE.SphereGeometry(0.36, 20, 14), 0xfff3d1, 0, -0.1, 0.24, body).scale.set(1, 1, 0.65);
  // face
  const face = new THREE.Group(); face.position.set(0, 0.08, 0.4); body.add(face);
  eye(face, -0.15, 0.03, 0, 1.15); eye(face, 0.15, 0.03, 0, 1.15);
  for (const sx of [-1, 1]) mesh(new THREE.SphereGeometry(0.07, 10, 8), 0xff8aa8, sx * 0.28, -0.1, -0.03, face).scale.set(1, 0.6, 0.4);
  const mouth = mesh(new THREE.TorusGeometry(0.05, 0.016, 6, 12, Math.PI), 0x6b2a3a, 0, -0.1, 0.03, face); mouth.rotation.z = Math.PI;
  // leaf crown
  const sprout = new THREE.Group(); sprout.position.set(0, 0.46, 0); body.add(sprout);
  mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.22, 6), 0x3f9b3a, 0, 0.1, 0, sprout);
  const leafGeo = new THREE.SphereGeometry(0.2, 12, 8); leafGeo.scale(1, 0.25, 0.55);
  const leaves = [];
  for (const sx of [-1, 1]) {
    const lp = new THREE.Group(); lp.position.set(0, 0.2, 0); sprout.add(lp);
    const l = mesh(leafGeo, 0x7ee04f, sx * 0.17, 0.04, 0, lp); l.rotation.z = sx * 0.45; outline(l, 1.12);
    leaves.push(lp);
  }
  // scarf
  const scarf = mesh(new THREE.TorusGeometry(0.36, 0.08, 8, 24), 0xff7a3d, 0, -0.32, 0, body); scarf.rotation.x = Math.PI / 2 + 0.15;
  const tail = new THREE.Group(); tail.position.set(0.18, -0.32, -0.3); body.add(tail);
  const tailM = mesh(new THREE.BoxGeometry(0.16, 0.05, 0.42), 0xff7a3d, 0, 0, -0.2, tail); tailM.rotation.y = 0.2;
  // arms
  const arms = [];
  for (const sx of [-1, 1]) {
    const a = new THREE.Group(); a.position.set(sx * 0.46, -0.1, 0.02); body.add(a);
    const h = mesh(new THREE.SphereGeometry(0.12, 12, 8), 0x5ad6b8, sx * 0.08, -0.08, 0, a); outline(h, 1.15);
    arms.push(a);
  }
  // feet
  const feet = [];
  for (const sx of [-1, 1]) {
    const f = new THREE.Group(); f.position.set(sx * 0.2, 0.12, 0); root.add(f);
    const fm = mesh(new THREE.SphereGeometry(0.15, 12, 8), 0xa4583a, 0, 0, 0.04, f); fm.scale.set(1, 0.7, 1.35); outline(fm, 1.12);
    feet.push(f);
  }
  root.traverse(o => { if (o.isMesh && o.material !== outlineMat) o.castShadow = true; });
  return { root, body, face, sprout, leaves, arms, feet, tail, mouth };
}

export function buildBumbleroot() {
  const root = new THREE.Group(), body = new THREE.Group(); body.position.y = 0.5; root.add(body);
  const b = mesh(new THREE.SphereGeometry(0.5, 16, 12), 0xc9803f, 0, 0, 0, body); b.scale.set(1, 0.9, 1); outline(b);
  const cap = mesh(new THREE.SphereGeometry(0.55, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0x7a4a2a, 0, 0.12, 0, body); cap.scale.set(1, 0.7, 1); outline(cap, 1.06);
  mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.25, 6), 0x5a3a20, 0, 0.55, 0, body);
  eye(body, -0.16, 0.02, 0.4, 1.1, 1); eye(body, 0.16, 0.02, 0.4, 1.1, 1);
  const feet = [];
  for (const sx of [-1, 1]) { const f = mesh(new THREE.SphereGeometry(0.16, 10, 8), 0x4a2e1c, sx * 0.22, 0.1, 0.05, root); f.scale.set(1, 0.7, 1.3); feet.push(f); }
  return { root, body, feet };
}

export function buildGrumpuff() {
  const root = new THREE.Group(), body = new THREE.Group(); body.position.y = 0.62; root.add(body);
  const g = jitter(new THREE.IcosahedronGeometry(0.6, 1), 0.12, 9);
  const b = mesh(g, toon(0xa66be0), 0, 0, 0, body); outline(b, 1.05);
  for (const sx of [-1, 1]) { const h = mesh(new THREE.ConeGeometry(0.1, 0.32, 8), 0xffe0a0, sx * 0.3, 0.5, 0, body); h.rotation.z = -sx * 0.4; }
  eye(body, -0.18, 0.08, 0.5, 1.2, 1.4); eye(body, 0.18, 0.08, 0.5, 1.2, 1.4);
  const mouth = mesh(new THREE.BoxGeometry(0.22, 0.05, 0.05), 0x3a1840, 0, -0.14, 0.55, body);
  const feet = [];
  for (const sx of [-1, 1]) { const f = mesh(new THREE.SphereGeometry(0.15, 10, 8), 0x6e3fa0, sx * 0.24, 0.1, 0.05, root); f.scale.set(1, 0.7, 1.3); feet.push(f); }
  const alert = textSprite('!', '#ffdf3d', 100); alert.position.set(0, 1.7, 0); alert.scale.set(1.2, 0.6, 1); alert.visible = false; root.add(alert);
  return { root, body, feet, alert, mouth };
}

export function buildBuzzwing() {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const b = mesh(new THREE.SphereGeometry(0.42, 16, 12), 0xffcf33, 0, 0, 0, body); b.scale.set(1, 0.95, 1.1); outline(b);
  for (const z of [-0.12, 0.12]) { const s = mesh(new THREE.TorusGeometry(0.4, 0.06, 6, 20), 0x2a2238, 0, 0, z - 0.06, body); s.scale.set(1.0, 0.95, 1); }
  mesh(new THREE.ConeGeometry(0.08, 0.25, 8), 0x2a2238, 0, -0.05, -0.5, body).rotation.x = -Math.PI / 2;
  eye(body, -0.14, 0.08, 0.36, 1, 0.8); eye(body, 0.14, 0.08, 0.36, 1, 0.8);
  const wingMat = new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0.75, side: THREE.DoubleSide });
  const wings = [];
  for (const sx of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(sx * 0.15, 0.32, -0.05); body.add(w);
    const wm = new THREE.Mesh(new THREE.CircleGeometry(0.32, 14), wingMat); wm.position.set(sx * 0.28, 0, 0); wm.rotation.x = -Math.PI / 2; wm.scale.set(1, 0.55, 1); w.add(wm);
    wings.push(w);
  }
  return { root, body, wings };
}

// ---------- items & props ----------
export const glimmerGeo = (() => { const g = new THREE.OctahedronGeometry(0.32, 0); g.scale(0.75, 1.1, 0.75); return g; })();
export const glimmerMat = new THREE.MeshToonMaterial({ color: 0x5fe8ff, emissive: 0x1a7fa8, gradientMap: grad });
export const glimmerBlueMat = new THREE.MeshToonMaterial({ color: 0xff7ae0, emissive: 0x8a1f70, gradientMap: grad });

export function buildShard() {
  const g = new THREE.Group();
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.6, 0), new THREE.MeshToonMaterial({ color: 0xffb21f, emissive: 0xc05a00, gradientMap: grad }));
  crystal.scale.set(0.7, 1.25, 0.7); g.add(crystal); outline(crystal, 1.08);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.06, 8, 32), new THREE.MeshBasicMaterial({ color: 0xfff1a8 }));
  ring.rotation.x = Math.PI / 2.4; g.add(ring);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(1.0, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.18, depthWrite: false }));
  g.add(glow);
  return { root: g, crystal, ring };
}
export function buildLifeLeaf() {
  const g = new THREE.Group();
  const lg = new THREE.SphereGeometry(0.45, 14, 10); lg.scale(1, 0.22, 0.6);
  const l = new THREE.Mesh(lg, new THREE.MeshToonMaterial({ color: 0x8cff5a, emissive: 0x2c8a10, gradientMap: grad })); l.rotation.z = 0.5; g.add(l); outline(l, 1.1);
  const vein = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.03, 0.04), toon(0xffffff)); vein.rotation.z = 0.5; vein.position.y = 0.06; g.add(vein);
  return { root: g };
}
export function buildSpring() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.65, 0.75, 0.2, 18), 0x6e6a86, 0, 0.1, 0, g);
  const coil = new THREE.Group(); g.add(coil);
  for (let i = 0; i < 3; i++) mesh(new THREE.TorusGeometry(0.42, 0.07, 6, 18), 0xd0d4e6, 0, 0.3 + i * 0.18, 0, coil).rotation.x = Math.PI / 2;
  const plate = mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.16, 18), 0xff4f6d, 0, 0.85, 0, g); outline(plate, 1.06);
  return { root: g, coil, plate };
}
export function buildBloom() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.5, 8), 0x3c9a35, 0, 0.25, 0, g);
  const head = new THREE.Group(); head.position.y = 0.55; g.add(head);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const p = mesh(new THREE.SphereGeometry(0.45, 10, 6), 0xff6fb0, Math.cos(a) * 0.75, 0, Math.sin(a) * 0.75, head); p.scale.set(1, 0.25, 0.6); p.rotation.y = -a;
  }
  const c = mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.28, 18), 0xffd84a, 0, 0.08, 0, head); outline(c, 1.05);
  return { root: g, head };
}
export function buildCrate(tex) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), new THREE.MeshToonMaterial({ map: tex, gradientMap: grad }));
  m.castShadow = true; m.receiveShadow = true; return m;
}
export function buildCheckpoint() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.3, 10), 0x9c8fb0, 0, 0.15, 0, g);
  mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.4, 8), 0x8b5a3c, 0, 1.4, 0, g);
  const arm = mesh(new THREE.BoxGeometry(0.7, 0.1, 0.1), 0x8b5a3c, 0.3, 2.5, 0, g);
  const lampMat = new THREE.MeshToonMaterial({ color: 0x8a8aa0, emissive: 0x000000, gradientMap: grad });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10), lampMat); lamp.position.set(0.6, 2.2, 0); g.add(lamp); outline(lamp, 1.1);
  mesh(new THREE.ConeGeometry(0.32, 0.25, 10), 0x5a3a60, 0.6, 2.5, 0, g);
  const banner = mesh(new THREE.PlaneGeometry(0.7, 0.9), new THREE.MeshToonMaterial({ color: 0x9a97b0, side: THREE.DoubleSide, gradientMap: grad }), -0.42, 1.95, 0, g);
  return { root: g, lamp, lampMat, banner, arm };
}
export function buildBeacon() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(1.4, 1.7, 0.6, 16), 0xf3e9ff, 0, 0.3, 0, g);
  mesh(new THREE.CylinderGeometry(0.9, 1.2, 1.2, 16), 0xd8c8f6, 0, 1.2, 0, g);
  const orbMat = new THREE.MeshToonMaterial({ color: 0x9ff7ff, emissive: 0x2fb7d8, gradientMap: grad });
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85, 1), orbMat); orb.position.y = 3.1; g.add(orb); outline(orb, 1.06);
  const rings = [];
  for (let i = 0; i < 2; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(1.35 + i * 0.3, 0.07, 8, 40), new THREE.MeshBasicMaterial({ color: i ? 0xffe46b : 0xffffff }));
    r.position.y = 3.1; g.add(r); rings.push(r);
  }
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 30, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xbff8ff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 18; g.add(beam);
  return { root: g, orb, rings, beam };
}
export function buildSpinner(len) {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.5, 0.6, 1.3, 12), 0x9c8fb0, 0, 0.65, 0, g);
  const bar = new THREE.Group(); bar.position.y = 1.0; g.add(bar);
  const log = mesh(new THREE.CylinderGeometry(0.28, 0.28, len * 2, 12), 0xb86a3c, 0, 0, 0, bar); log.rotation.z = Math.PI / 2;
  // all spikes merged into a single mesh
  const spikes = [], cone = new THREE.ConeGeometry(0.14, 0.4, 6);
  for (const sx of [-1, 1]) for (let i = 1; i <= Math.floor(len / 0.9); i++) {
    spikes.push({ geo: cone, matrix: M4(sx * i * 0.9, 0.38, 0), color: 0xf2f0ff });
    spikes.push({ geo: cone, matrix: M4(sx * i * 0.9, -0.38, 0, 0, 1, 1, 1, 0, Math.PI), color: 0xf2f0ff });
  }
  const sp = new THREE.Mesh(mergeParts(spikes), vcolToon); sp.castShadow = true; bar.add(sp);
  return { root: g, bar };
}
export function buildStump() {
  const g = new THREE.Group();
  const s = mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.7, 14), 0x9b6a42, 0, 0.35, 0, g); outline(s, 1.04);
  const top = mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.04, 14), 0xf0cf9a, 0, 0.71, 0, g);
  const mark = mesh(new THREE.TorusGeometry(0.35, 0.05, 6, 20), 0xffc93d, 0, 0.74, 0, g); mark.rotation.x = Math.PI / 2;
  return { root: g, mark };
}
export function buildCloud(seed = 1, s = 1) {
  const r = rng(seed), parts = [];
  for (let i = 0; i < 6; i++) parts.push({ geo: new THREE.SphereGeometry((0.9 + r() * 0.8) * s, 10, 8), matrix: M4((r() - .5) * 4 * s, (r() - .3) * 0.8 * s, (r() - .5) * 2 * s), color: 0xffffff });
  return parts;
}
export function buildSign(text) {
  const g = new THREE.Group();
  mesh(new THREE.BoxGeometry(0.15, 1.2, 0.15), 0x8b5a3c, 0, 0.6, 0, g);
  const tex = canvasTex(256, 128, (c, w, h) => {
    c.fillStyle = '#e8b878'; c.fillRect(0, 0, w, h); c.strokeStyle = '#7a4a22'; c.lineWidth = 10; c.strokeRect(5, 5, w - 10, h - 10);
    c.fillStyle = '#4a2a10'; c.font = '700 44px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    text.split('\n').forEach((l, i, a) => c.fillText(l, w / 2, h / 2 + (i - (a.length - 1) / 2) * 46));
  });
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.75, 0.1), [toon(0xc99a63), toon(0xc99a63), toon(0xc99a63), toon(0xc99a63), new THREE.MeshToonMaterial({ map: tex, gradientMap: grad }), toon(0xc99a63)]);
  board.position.y = 1.35; board.castShadow = true; g.add(board);
  return g;
}
