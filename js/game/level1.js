// World 1-1 "Meadowtop Hills" (Grassland Kingdom).
// Route: Start Meadow → Stepping Stones → Windmill Green (checkpoint) → Sky Ferry → Thornwood Hill → Beacon Summit.
// Secrets: a hidden spring to a cloud garden, a wall-jump chute, and a secret cove reached by fading platforms.
import * as THREE from '../../vendor/three.module.min.js';
import * as M from './models.js';
import * as O from './objects.js';
import { Bumbleroot, Grumpuff, Buzzwing } from './enemies.js';

export const level1 = {
  id: '1-1', world: 1, name: 'Meadowtop Hills',
  spawn: [0, 0, 10], spawnYaw: Math.PI, killY: -8,
  theme: { skyTop: 0x3aa7ff, skyHorizon: 0xc4ecff, water: 0x1f8fd8, waterLight: 0x7fe0ff, waterY: -3 },
  shardIds: ['cloud', 'chute', 'cove'],

  build(game) {
    const { phys, glimmers: G } = game;
    const parts = [];                 // static scenery merged into one mesh
    const add = (arr) => { for (const p of arr) parts.push(p); };
    const r = M.rng(2024);

    // --- helpers that create collision + visuals together ---
    const island = (x, z, rad, top, depth = 7, pal) => {
      add(M.islandParts(x, z, rad, top, depth, Math.round(x * 7 + z), pal));
      phys.add('cyl', { x, z, r: rad, top, bottom: top - depth, surface: 'grass' });
    };
    const block = (x, z, w, d, top, h, topC = 0x7fdc5a, sideC = 0xd9c7a6, yaw = 0) => {
      add(M.boxParts(x, top - h, z, w, h, d, topC, sideC, yaw));
      phys.add('box', { x, z, hx: w / 2, hz: d / 2, top, bottom: top - h, yaw, surface: 'stone' });
    };
    const tree = (x, y, z, s = 1, kind = 0) => {
      add(M.treeParts(x, y, z, s, Math.round(x * 13 + z * 7), kind));
      phys.add('cyl', { x, z, r: 0.32 * s, top: y + 2.2 * s, bottom: y, camBlock: false });
    };
    const house = (x, y, z, yaw, wall, roof) => {
      add(M.houseParts(x, y, z, yaw, wall, roof));
      phys.add('box', { x, z, hx: 1.3, hz: 1.2, top: y + 2.2, bottom: y, yaw, surface: 'stone' });
      phys.add('box', { x, z, hx: 0.75, hz: 0.7, top: y + 3.1, bottom: y + 2.2, yaw, surface: 'stone' });
    };
    const rimDecor = (cx, cz, rad, top, n, seed) => {
      const rr = M.rng(seed);
      for (let i = 0; i < n; i++) {
        const a = rr() * Math.PI * 2, d = rad - 1.2 - rr() * 1.5;
        const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, k = rr();
        if (k < 0.35) add(M.bushParts(x, top, z, 0.8 + rr() * 0.5, i + seed));
        else if (k < 0.5) add(M.rockParts(x, top, z, 0.6 + rr() * 0.6, i + seed));
        else for (let f = 0; f < 3; f++) add(M.flowerParts(x + rr() - .5, top, z + rr() - .5, [0xff6fb0, 0xffffff, 0xffd84a, 0xb28cff][(i + f) % 4], f));
      }
    };
    const flowersPatch = (cx, cz, top, n, rad, seed) => {
      const rr = M.rng(seed);
      for (let i = 0; i < n; i++) { const a = rr() * 6.28, d = Math.sqrt(rr()) * rad; add(M.flowerParts(cx + Math.cos(a) * d, top, cz + Math.sin(a) * d, [0xff6fb0, 0xffffff, 0xffd84a, 0xff8f5a][i % 4], i)); }
    };
    const fenceCol = (x1, z1, x2, z2, y) => {
      add(M.fenceParts(x1, z1, x2, z2, y));
      const len = Math.hypot(x2 - x1, z2 - z1);
      phys.add('box', { x: (x1 + x2) / 2, z: (z1 + z2) / 2, hx: 0.1, hz: len / 2, yaw: Math.atan2(x2 - x1, z2 - z1), top: y + 0.8, bottom: y, camBlock: false });
    };
    const objs = game.objects, enemies = game.enemies;
    const sign = (x, y, z, yaw, text) => { const s = M.buildSign(text); s.position.set(x, y, z); s.rotation.y = yaw; game.scene.add(s); phys.add('box', { x, z, hx: 0.1, hz: 0.1, top: y + 1.7, bottom: y, camBlock: false }); };

    // =====================================================================
    // A. START MEADOW  (centre 0,0  r 15  top 0)
    // =====================================================================
    island(0, 0, 15, 0, 8);
    house(-9, 0, 5, Math.PI / 2.4, 0xfff1d6, 0xe2574c);
    house(9.5, 0, 6, -Math.PI / 2.2, 0xe8f4ff, 0x4f8ee2);
    sign(2.6, 0, 8.5, Math.PI + 0.3, 'Meadowtop\nHills');
    fenceCol(-4, 13, 4, 13, 0);
    for (const [x, z, s, k] of [[-12, -3, 1.1, 0], [-11, 9, 0.9, 1], [12, -2, 1, 0], [6, 11, 0.8, 1], [-5, 11.5, 0.9, 0], [13, 3, 0.8, 1], [-13, 3, 1, 1]]) tree(x, 0, z, s, k);
    rimDecor(0, 0, 15, 0, 26, 11);
    flowersPatch(-3, 4, 0, 18, 3, 5);
    flowersPatch(5, -4, 0, 10, 2, 6);

    // tutorial steps up to the lookout mesa (left side)
    block(-4.5, -3.5, 2.4, 2.4, 1.0, 2, 0x7fdc5a, 0xd9c7a6);
    block(-7.2, -5.5, 2.4, 2.4, 2.1, 3, 0x7fdc5a, 0xd9c7a6);
    block(-9.6, -7.6, 2.4, 2.4, 3.2, 4, 0x7fdc5a, 0xd9c7a6);
    island(-10.5, -11.5, 3.2, 4.4, 5.5, { grass: 0x86e35a });
    G.arc([-4.5, 1.8, -3.5], [-7.2, 2.9, -5.5], 0.8, 3);
    G.arc([-7.2, 2.9, -5.5], [-9.6, 4.0, -7.6], 0.8, 3);
    G.circle([-10.5, 5.2, -11.5], 1.8, 8);
    tree(-11.2, 4.4, -12.6, 0.7, 1);

    // starting trail toward the stones
    G.line([0, 0.8, 6], [0, 0.8, -6], 7);
    // crates near the path
    objs.push(new O.Crate(game, 4.5, 0, -1, 4), new O.Crate(game, 5.8, 0, -1, 3), new O.Crate(game, 5.1, 1.2, -1, 5));
    // first enemies
    enemies.push(new Bumbleroot(game, -2, 0, -8, [[-4, -8], [5, -8]]));
    enemies.push(new Bumbleroot(game, 8, 0, 1, [[8, 2], [8, -8]]));

    // SECRET 1: spring hidden in a bush ring on the right rim → cloud garden with a Sun Shard
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; add(M.bushParts(11.2 + Math.cos(a) * 1.7, 0, -9.2 + Math.sin(a) * 1.7, 0.9, 40 + i, 0x47b63a)); }
    objs.push(new O.Spring(game, 11.2, 0, -9.2, 25));
    // cloud garden
    const cloudParts = M.buildCloud(9, 1.4);
    for (const p of cloudParts) { p.matrix.premultiply(new THREE.Matrix4().makeTranslation(12.5, 7.2, -14)); parts.push(p); }
    add([{ geo: new THREE.CylinderGeometry(3.6, 3.2, 0.9, 20), matrix: M.M4(12.5, 7.55, -14), color: 0xffffff }]);
    phys.add('cyl', { x: 12.5, z: -14, r: 3.6, top: 8.0, bottom: 6.6, surface: 'cloud' });
    G.circle([12.5, 8.9, -14], 2.4, 8, { pink: true });
    objs.push(new O.Zone(12.5, 8, -14, 3.6, 3, g => g.secretFound('Cloud Garden')));
    game.addShard('cloud', 12.5, 9.4, -14);

    // =====================================================================
    // B. STEPPING STONES  (z -18 .. -29)
    // =====================================================================
    const stones = [[0.5, -18.5, 0.6], [-1.5, -23.8, 1.4], [1, -29, 0.7]];
    for (const [x, z, t] of stones) { island(x, z, 1.7, t, 4, { grass: 0x8be65e }); }
    G.arc([0, 0.8, -14.5], [0.5, 1.4, -18.5], 1.6, 4);
    G.arc([0.5, 1.4, -18.5], [-1.5, 2.2, -23.8], 1.8, 4);
    G.arc([-1.5, 2.2, -23.8], [1, 1.5, -29], 1.8, 4);
    G.arc([1, 1.5, -29], [0.5, 1.8, -33], 1.4, 3);
    enemies.push(new Buzzwing(game, -0.3, 3.6, -26.3, { rx: 2.6, rz: 0.8, speed: 1 }));

    // =====================================================================
    // C. WINDMILL GREEN  (centre 0,-44  r 12.5  top 1)
    // =====================================================================
    island(0, -44, 12.5, 1, 8, { grass: 0x74d84e });
    rimDecor(0, -44, 12.5, 1, 22, 21);
    flowersPatch(-2, -40, 1, 14, 2.5, 22);
    for (const [x, z, s, k] of [[-10, -40, 1, 0], [-6, -54, 0.9, 1], [10.5, -38, 0.9, 0], [3, -54.5, 0.8, 1]]) tree(x, 1, z, s, k);
    game.checkpoints.push(new O.Checkpoint(game, 2.8, 1, -35, -0.4));
    objs.push(game.checkpoints[0]);
    sign(-2.2, 1, -34.6, Math.PI - 0.3, 'Windmill\nGreen');

    // windmill (decor with collision)
    add([{ geo: new THREE.CylinderGeometry(1.4, 2.0, 7, 10), matrix: M.M4(-7.5, 4.5, -49), color: 0xfff1d6 },
         { geo: new THREE.ConeGeometry(2.1, 2.2, 10), matrix: M.M4(-7.5, 9.1, -49), color: 0x7a5fd0 },
         { geo: new THREE.BoxGeometry(0.9, 1.5, 0.2), matrix: M.M4(-7.5 + 1.6, 1.75, -48.2, 0.9), color: 0x8b5a3c }]);
    phys.add('cyl', { x: -7.5, z: -49, r: 1.9, top: 8, bottom: 1 });
    const blades = new THREE.Group(); blades.position.set(-6.2, 7.2, -47.6); blades.rotation.y = 0.9;
    for (let i = 0; i < 4; i++) { const b = M.mesh(new THREE.BoxGeometry(0.5, 4.2, 0.1), 0xfff8ea, 0, 2.1, 0); const g = new THREE.Group(); g.rotation.z = i * Math.PI / 2; g.add(b); blades.add(g); }
    M.mesh(new THREE.SphereGeometry(0.35, 10, 8), 0x7a5fd0, 0, 0, 0, blades);
    game.scene.add(blades); game.spinners.push({ update: (dt) => { blades.children.forEach(c => { if (c.isGroup) c.rotation.z += dt * 1.2; }); } });

    // bounce bloom → floating garden with a crate holding a Life Leaf
    objs.push(new O.Bloom(game, -3, 1, -38.5, 17));
    block(-7, -38, 3.2, 3.2, 6.6, 1.2, 0x86e35a, 0xd9c7a6);
    G.line([-6, 7.4, -37], [-8, 7.4, -39], 4);
    objs.push(new O.Crate(game, -7.5, 6.6, -38.8, (g, c) => g.spawnPickup('life', c.pos.x, c.pos.y + 1, c.pos.z)));
    G.line([-3, 3, -38.5], [-3, 5.5, -38.5], 3);

    // SECRET 2: wall-jump chute (two tall walls) with a Sun Shard on top
    const chuteZ = -46, wA = 7.2, wB = 10.4, chuteTop = 10;
    block(wA, chuteZ, 1, 3, chuteTop, chuteTop - 1, 0xc9b8f0, 0xeee6ff);
    block(wB, chuteZ, 1, 3, chuteTop, chuteTop - 1, 0xc9b8f0, 0xeee6ff);
    block(wB + 1.6, chuteZ, 2.4, 3, chuteTop, 1.2, 0xc9b8f0, 0xeee6ff);
    for (let y = 2.5; y <= 9; y += 2.1) G.add((wA + wB) / 2, y, chuteZ);
    game.addShard('chute', wB + 1.8, chuteTop + 1.2, chuteZ);
    sign(8.8, 1, -42.2, Math.PI, 'Wall\nJump!');

    // enemies on the green
    enemies.push(new Grumpuff(game, -3, 1, -46, { sight: 7.5 }));
    enemies.push(new Grumpuff(game, 4, 1, -51, { sight: 7.5 }));
    objs.push(new O.Crate(game, 1.5, 1, -42, 3), new O.Crate(game, -0.2, 1, -50, 4));
    G.line([0, 1.8, -36], [0, 1.8, -52], 6);

    // =====================================================================
    // D. SKY FERRY: moving platforms  (z -60 .. -74)
    // =====================================================================
    objs.push(new O.MovingPlatform(game, { shape: 'box', w: 3.2, d: 3.2, h: 0.7, color: 0xfff1d6, trim: 0x4fc2ff,
      path: t => ({ x: Math.sin(t * 0.85) * 4.5, y: 1.4, z: -60.5 }) }));
    objs.push(new O.MovingPlatform(game, { shape: 'cyl', r: 1.9, h: 0.7, color: 0xfff1d6, trim: 0xffb84f,
      path: t => ({ x: 0, y: 2.6 + Math.sin(t * 1.1) * 1.9, z: -66 }) }));
    objs.push(new O.MovingPlatform(game, { shape: 'box', w: 9, d: 2.0, h: 0.6, color: 0xfff1d6, trim: 0xff6fb0,
      path: t => ({ x: 0, y: 3, z: -72.5, yaw: t * 0.65 }) }));
    G.line([0, 2.3, -58], [0, 2.3, -63], 3);
    G.line([0, 5.8, -66], [0, 5.8, -66], 1);
    G.circle([0, 3.9, -72.5], 3.5, 6);

    // SECRET 3 path: fading platforms to the right lead to a hidden cove
    objs.push(new O.FadePlatform(game, 4.6, 2.8, -66.5), new O.FadePlatform(game, 8.4, 3.4, -67.6), new O.FadePlatform(game, 12.2, 3.9, -68.4));
    G.line([4.6, 3.6, -66.5], [12.2, 4.7, -68.4], 4, {});
    island(18, -69, 4.6, 3.6, 6, { grass: 0x5ccf72 });
    for (const [x, z] of [[20.5, -66.5], [15.6, -72], [21, -71.5]]) tree(x, 3.6, z, 0.75, 1);
    rimDecor(18, -69, 4.6, 3.6, 8, 31);
    objs.push(new O.Stump(game, 18, 3.6, -69, g => {
      g.revealShard('cove'); g.glimmers.burst(new THREE.Vector3(18, 4.6, -69), 8);
    }));
    game.addShard('cove', 18, 5.3, -69, true);
    objs.push(new O.Zone(18, 3.6, -69, 4.6, 3, g => g.secretFound('Hidden Cove')));
    sign(16, 3.6, -66.4, -2.4, 'Pound\nthe stump');

    // =====================================================================
    // E. THORNWOOD HILL  (centre 0,-90  r 13  top 2)
    // =====================================================================
    island(0, -90, 13, 2, 8, { grass: 0x6dd44a });
    rimDecor(0, -90, 13, 2, 22, 41);
    for (const [x, z, s, k] of [[-10.5, -86, 1.1, 1], [10.5, -84, 0.9, 0], [-8, -98, 0.9, 0], [9, -97, 1, 1], [-11, -93, 0.8, 0]]) tree(x, 2, z, s, k);
    objs.push(new O.Spinner(game, 0, 2, -86, 4.6, 1.5));
    G.circle([0, 3.0, -86], 2.6, 8);
    enemies.push(new Bumbleroot(game, -5, 2, -92, [[-7, -88], [-4, -96], [-7, -88]]));
    enemies.push(new Bumbleroot(game, 6, 2, -92, [[5, -88], [7, -96]]));
    enemies.push(new Grumpuff(game, 0, 2, -96, { sight: 7 }));
    // crate fort, one crate hides a Life Leaf
    objs.push(new O.Crate(game, -8.5, 2, -90.5, 3), new O.Crate(game, -8.5, 3.2, -90.5, (g, c) => g.spawnPickup('life', c.pos.x, c.pos.y + 0.8, c.pos.z)), new O.Crate(game, -9.7, 2, -90.5, 3));
    flowersPatch(4, -82, 2, 12, 2.5, 42);

    // =====================================================================
    // F. BEACON SUMMIT  (tiers rising to the goal)
    // =====================================================================
    // ramp from the hill up to tier 1 (rises toward -z)
    add([{ geo: new THREE.BoxGeometry(4, 1, Math.hypot(6.5, 3)), matrix: M.M4(0, 2.95, -104.2, 0, 1, 1, 1, Math.atan2(3, 6.5)), color: (v, n) => n.y > 0.5 ? new THREE.Color(0x9a7a5a) : new THREE.Color(0xc99a63) }]);
    phys.add('ramp', { x: 0, z: -104.2, hx: 2, hz: 3.25, yaw: Math.PI, top0: 2, top: 5, bottom: 0.5, surface: 'wood' });
    island(0, -112, 5.2, 5, 7, { grass: 0x7fdc5a });
    G.line([0, 3.2, -101.5], [0, 5.8, -106.5], 4);
    block(3.4, -114.6, 1.8, 1.8, 6.5, 1.5, 0x7fdc5a, 0xd9c7a6);
    island(5.5, -119, 3.4, 8, 6, { grass: 0x86e35a });
    G.arc([3.4, 7.2, -114.6], [5.5, 8.8, -119], 1.2, 3);
    objs.push(new O.Spring(game, -2.6, 5, -113.5, 21));
    enemies.push(new Buzzwing(game, 1.5, 10.2, -121.5, { rx: 2.2, rz: 1.2, speed: 0.8 }));
    island(-1.5, -124.5, 4.5, 11.5, 7, { grass: 0x8be65e });
    G.arc([5.5, 9, -119], [1.5, 12.4, -123], 2.4, 5);
    game.goal = new O.Goal(game, -1.5, 11.5, -125.5);
    objs.push(game.goal);
    rimDecor(-1.5, -124.5, 4.5, 11.5, 8, 51);

    // background vista islands (decor only)
    for (const [x, z, rad, top] of [[-55, -40, 14, 4], [60, -70, 18, 7], [-48, -120, 12, 10], [40, 10, 10, 2], [-40, 25, 9, 1], [25, -150, 16, 12]]) {
      add(M.islandParts(x, z, rad, top, 9, x + z));
      const rr = M.rng(x * 3 + z);
      for (let i = 0; i < 6; i++) { const a = rr() * 6.28, d = rr() * rad * 0.8; add(M.treeParts(x + Math.cos(a) * d, top, z + Math.sin(a) * d, 1.2 + rr(), i, i % 2)); }
    }

    // merge all static scenery into one mesh (one draw call)
    const staticMesh = new THREE.Mesh(M.mergeParts(parts), M.vcolFlat);
    staticMesh.castShadow = true; staticMesh.receiveShadow = true;
    game.scene.add(staticMesh);
  },
};
