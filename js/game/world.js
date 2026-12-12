// Sky dome, sun, lighting, animated water, drifting clouds.
import * as THREE from '../../vendor/three.module.min.js';
import * as M from './models.js';

export function buildEnvironment(scene, quality, theme = {}) {
  const top = new THREE.Color(theme.skyTop || 0x3aa7ff), hor = new THREE.Color(theme.skyHorizon || 0xbfeaff);
  scene.fog = new THREE.Fog(hor, 70, 240);
  scene.background = hor;

  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: top }, hor: { value: hor }, sunDir: { value: new THREE.Vector3(0.45, 0.5, -0.75).normalize() } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; varying vec3 vP;
      void main(){ float h = clamp(vP.y*1.6, 0.0, 1.0); vec3 c = mix(hor, top, pow(h, 0.8));
      float s = max(dot(normalize(vP), sunDir), 0.0); c += vec3(1.0,0.95,0.75) * (pow(s, 600.0)*1.2 + pow(s, 12.0)*0.25);
      gl_FragColor = vec4(c,1.0); }`,
  }));
  sky.renderOrder = -10; scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xdff4ff, 0x6a8a4a, 1.1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2dc, 2.1);
  sun.position.set(30, 50, 20);
  if (quality.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
    const s = sun.shadow.camera; s.left = -26; s.right = 26; s.top = 26; s.bottom = -26; s.near = 1; s.far = 140;
    sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.04;
  }
  scene.add(sun, sun.target);

  // water
  const water = new THREE.Mesh(new THREE.PlaneGeometry(700, 700, 60, 60), new THREE.ShaderMaterial({
    transparent: false, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { t: { value: 0 }, deep: { value: new THREE.Color(theme.water || 0x1f8fd8) }, light: { value: new THREE.Color(theme.waterLight || 0x6fd8ff) } }]),
    vertexShader: `uniform float t; varying float vH; varying vec2 vW;
      #include <fog_pars_vertex>
      void main(){ vec3 p = position; float h = sin(p.x*0.12+t*1.2)*0.25 + cos(p.y*0.15+t*0.9)*0.25; p.z += h; vH = h; vW = p.xy;
      vec4 mvPosition = modelViewMatrix * vec4(p,1.0); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform vec3 deep; uniform vec3 light; uniform float t; varying float vH; varying vec2 vW;
      #include <fog_pars_fragment>
      void main(){ float k = smoothstep(-0.3, 0.45, vH); vec3 c = mix(deep, light, k*0.7);
      float sp = step(0.93, sin(vW.x*0.9 + t*1.6) * sin(vW.y*0.8 - t*1.1)); c = mix(c, vec3(1.0), sp*0.35);
      gl_FragColor = vec4(c,1.0);
      #include <fog_fragment>
      }`,
  }));
  water.rotation.x = -Math.PI / 2; water.position.y = theme.waterY ?? -1; scene.add(water);

  // distant clouds (one merged mesh) + a few background islands for depth
  const cloudParts = [], rnd = M.rng(77);
  for (let i = 0; i < 18; i++) {
    const a = rnd() * Math.PI * 2, r = 120 + rnd() * 90, y = 18 + rnd() * 30, s = 2 + rnd() * 2.5;
    for (const p of M.buildCloud(i + 3, s)) { p.matrix.premultiply(new THREE.Matrix4().makeTranslation(Math.cos(a) * r, y, Math.sin(a) * r)); cloudParts.push(p); }
  }
  const clouds = new THREE.Mesh(M.mergeParts(cloudParts), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.92 }));
  scene.add(clouds);

  return {
    sun, water, clouds, sky,
    update(dt, focus) {
      water.material.uniforms.t.value += dt;
      clouds.rotation.y += dt * 0.004;
      sun.position.set(focus.x + 30, focus.y + 50, focus.z + 20);
      sun.target.position.copy(focus);
      sky.position.copy(focus).setY(0);
    },
  };
}
