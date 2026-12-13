import * as THREE from "./vendor/three.module.js";

/* ==========================================================================
   Scene — a misty lake at golden hour.
   Everything is procedural: a gradient sky with a low sun, receding ridge
   silhouettes, an instanced pine forest, planar-reflection water, drifting
   fog banks and floating pollen.

   Framing note: the camera is a 50deg-FOV perspective camera 2.2 units above
   the water, so the horizon lands at ~32% of the viewport height and one
   degree of elevation is ~2% of the frame. Ridge heights below are derived
   from that mapping so the layers nest instead of colliding.
   ========================================================================== */

const canvas = document.getElementById("world");
const sceneEl = document.getElementById("scene") || canvas?.parentElement || document.body;

const markReady = () => {
  sceneEl.classList.add("is-ready");
  window.dispatchEvent(new CustomEvent("scene:ready"));
};

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isSmall = window.matchMedia("(max-width: 780px)").matches;

THREE.ColorManagement.enabled = false;

/* ---------------------------------- math --------------------------------- */

const hash1 = (n) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};
const noise1 = (x) => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash1(i) * (1 - u) + hash1(i + 1) * u;
};
const fbm1 = (x, oct = 5) => {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) {
    v += a * noise1(x * f);
    f *= 2.03;
    a *= 0.5;
  }
  return v;
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

/* -------------------------------- palette -------------------------------- */

const PAL = {
  gold: {
    // Deep blue at the zenith so the hero headline clears 4.5:1, warming to
    // gold at the waterline. Ridges are blue-grey, not green: distant hills
    // scatter short wavelengths, and the cool silhouettes are what make the
    // warm horizon read as golden hour.
    zenith: "#123449",
    upper: "#3f6d84",
    mid: "#b99b93",
    warm: "#f0a868",
    horizon: "#ffc37a",
    sun: "#ffe1a8",
    haze: "#f6c493",
    fog: "#cbb092",
    ridge: ["#7d9aa8", "#5e7d8c", "#456070", "#2d4453", "#1b2b36"],
    deep: "#0a1f26",
    shallow: "#1d4348",
    cloud: "#ffdcb4",
    ground: "#16232a",
  },
  sunset: {
    zenith: "#0c1029",
    upper: "#232049",
    mid: "#6b4d6b",
    warm: "#e8794a",
    horizon: "#ff8452",
    sun: "#ffd2a6",
    haze: "#d97a5f",
    fog: "#a06660",
    ridge: ["#584a66", "#443a56", "#322a44", "#211c31", "#121020"],
    deep: "#05070f",
    shallow: "#171b2e",
    cloud: "#ffa87e",
    ground: "#120f1c",
  },
};

// ~5.7deg above the horizon and a touch right of centre, so the sun sits in
// the notch between the ridge lines.
const SUN_DIR = new THREE.Vector3(0.26, 0.10, -1).normalize();

/* ------------------------------- renderer -------------------------------- */

let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isSmall,
    powerPreference: "high-performance",
    alpha: false,
    stencil: false,
  });
} catch (err) {
  console.warn("WebGL unavailable — falling back to the CSS gradient.", err);
  sceneEl.classList.add("is-failed");
}

const clock = new THREE.Clock();

if (renderer) {
  const DPR = Math.min(window.devicePixelRatio || 1, isSmall ? 1.6 : 2);
  renderer.setPixelRatio(DPR);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  // Colours are authored in sRGB, so skip three's linear->sRGB output pass;
  // otherwise everything is gamma-brightened and the scene reads washed out.
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(new THREE.Color(PAL.gold.horizon), 1);

  const scene = new THREE.Scene();
  // Only the pine forest uses scene fog; every other material ships its own
  // atmospheric term, so this density is tuned for trees alone.
  scene.fog = new THREE.FogExp2(new THREE.Color(PAL.gold.fog), 0.0045);

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 3000);
  camera.position.set(0, 2.2, 16);

  /* ---------------------------------- sky --------------------------------- */

  const skyUniforms = {
    uTime: { value: 0 },
    uMode: { value: 0 },
    uSunDir: { value: SUN_DIR.clone() },
    uZenithA: { value: new THREE.Color(PAL.gold.zenith) },
    uUpperA: { value: new THREE.Color(PAL.gold.upper) },
    uMidA: { value: new THREE.Color(PAL.gold.mid) },
    uWarmA: { value: new THREE.Color(PAL.gold.warm) },
    uHorizonA: { value: new THREE.Color(PAL.gold.horizon) },
    uSunA: { value: new THREE.Color(PAL.gold.sun) },
    uHazeA: { value: new THREE.Color(PAL.gold.haze) },
    uGroundA: { value: new THREE.Color(PAL.gold.ground) },
    uCloudA: { value: new THREE.Color(PAL.gold.cloud) },
    uZenithB: { value: new THREE.Color(PAL.sunset.zenith) },
    uUpperB: { value: new THREE.Color(PAL.sunset.upper) },
    uMidB: { value: new THREE.Color(PAL.sunset.mid) },
    uWarmB: { value: new THREE.Color(PAL.sunset.warm) },
    uHorizonB: { value: new THREE.Color(PAL.sunset.horizon) },
    uSunB: { value: new THREE.Color(PAL.sunset.sun) },
    uHazeB: { value: new THREE.Color(PAL.sunset.haze) },
    uGroundB: { value: new THREE.Color(PAL.sunset.ground) },
    uCloudB: { value: new THREE.Color(PAL.sunset.cloud) },
  };

  // World-centred (not camera-parented) so the mirrored reflection camera
  // sees exactly the same gradient.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1400, 48, 28),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vDir;
        uniform float uTime, uMode;
        uniform vec3 uSunDir;
        uniform vec3 uZenithA, uUpperA, uMidA, uWarmA, uHorizonA, uSunA, uHazeA, uGroundA, uCloudA;
        uniform vec3 uZenithB, uUpperB, uMidB, uWarmB, uHorizonB, uSunB, uHazeB, uGroundB, uCloudB;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 5; i++) { v += a * vnoise(p); p *= 2.03; a *= 0.5; }
          return v;
        }

        void main() {
          vec3 dir = normalize(vDir);
          vec3 zenith  = mix(uZenithA,  uZenithB,  uMode);
          vec3 upper   = mix(uUpperA,   uUpperB,   uMode);
          vec3 mid     = mix(uMidA,     uMidB,     uMode);
          vec3 warm    = mix(uWarmA,    uWarmB,    uMode);
          vec3 horizon = mix(uHorizonA, uHorizonB, uMode);
          vec3 sunCol  = mix(uSunA,     uSunB,     uMode);
          vec3 hazeCol = mix(uHazeA,    uHazeB,    uMode);
          vec3 ground  = mix(uGroundA,  uGroundB,  uMode);
          vec3 cloudCol= mix(uCloudA,   uCloudB,   uMode);

          float h = dir.y;
          float up = clamp(h, 0.0, 1.0);

          // Stops are tight because a 50deg lens only shows ~16deg of sky
          // above the waterline — a "correct" wide gradient would look flat.
          vec3 col = mix(horizon, warm, smoothstep(0.0, 0.048, up));
          col = mix(col, mid,    smoothstep(0.030, 0.115, up));
          col = mix(col, upper,  smoothstep(0.095, 0.235, up));
          col = mix(col, zenith, smoothstep(0.220, 0.560, up));
          col = mix(col, ground, smoothstep(0.010, -0.085, h));

          vec3 sd = normalize(uSunDir);
          float d = max(dot(dir, sd), 0.0);
          // Sun disc is small and does not clip; bloom stays tight so the
          // frame keeps its mid-tones and cream text remains readable.
          col += sunCol * smoothstep(0.99965, 0.99995, d) * 1.15;
          col += sunCol * pow(d, 260.0) * 0.30;
          col += sunCol * pow(d, 40.0)  * 0.10;
          col += sunCol * pow(d, 12.0)  * 0.028;

          // thin amber band right at the waterline
          float band = exp(-abs(h) * 22.0);
          col = mix(col, hazeCol, band * 0.30);

          // wispy high cloud, brighter on the sun side
          vec2 cp = dir.xz / max(abs(h) + 0.24, 0.08) * 0.38;
          float c = fbm(cp * 1.28 + vec2(uTime * 0.0052, uTime * 0.0021));
          c = smoothstep(0.58, 0.99, c);
          c *= smoothstep(0.040, 0.230, up) * (1.0 - smoothstep(0.40, 0.92, up) * 0.92);
          vec3 litCloud = mix(cloudCol, cloudCol * 1.05 + vec3(0.06, 0.03, 0.0), pow(d, 2.0));
          col = mix(col, litCloud, c * 0.32);

          // directional warmth low in the sky
          float w = pow(d, 3.0) * (1.0 - smoothstep(0.0, 0.34, up));
          col = mix(col, hazeCol, w * 0.34);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  /* -------------------------------- ridges -------------------------------- */

  const ridgeUniforms = {
    uMode: { value: 0 },
    uFogA: { value: new THREE.Color(PAL.gold.haze) },
    uFogB: { value: new THREE.Color(PAL.sunset.haze) },
  };

  function makeRidge({ z, width, base, amp, seed, colorIndex, fog, rim }) {
    const cols = isSmall ? 130 : 230;
    const positions = [];
    const tAttr = [];
    const xAttr = [];
    const index = [];

    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const x = -width / 2 + u * width;
      const n = fbm1(x * 0.0042 + seed, 6);
      const sharp = Math.pow(clamp(n, 0, 1), 1.30);
      const detail = fbm1(x * 0.026 + seed * 3.1, 4) * 0.14;
      const y = base + amp * (sharp + detail);

      positions.push(x, -90, 0, x, y, 0);
      tAttr.push(0, 1);
      xAttr.push(u * 2 - 1, u * 2 - 1);
      if (i < cols) {
        const a = i * 2;
        index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("aT", new THREE.Float32BufferAttribute(tAttr, 1));
    geo.setAttribute("aX", new THREE.Float32BufferAttribute(xAttr, 1));
    geo.setIndex(index);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...ridgeUniforms,
        uColorA: { value: new THREE.Color(PAL.gold.ridge[colorIndex]) },
        uColorB: { value: new THREE.Color(PAL.sunset.ridge[colorIndex]) },
        uFog: { value: fog },
        uRim: { value: rim },
      },
      side: THREE.DoubleSide,
      depthWrite: true,
      vertexShader: /* glsl */ `
        attribute float aT;
        attribute float aX;
        varying float vT;
        varying float vX;
        void main() {
          vT = aT;
          vX = aX;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying float vT;
        varying float vX;
        uniform float uMode, uFog, uRim;
        uniform vec3 uColorA, uColorB, uFogA, uFogB;

        void main() {
          vec3 base = mix(uColorA, uColorB, uMode);
          vec3 fog  = mix(uFogA, uFogB, uMode);

          // vertical falloff + a slow lateral wobble so the mass reads as
          // terrain rather than a flat cut-out
          float shade = 0.80 + 0.20 * smoothstep(0.0, 1.0, vT);
          shade *= 0.95 + 0.10 * sin(vX * 6.0 + uMode * 2.0);
          vec3 col = base * shade;

          col = mix(col, fog, uFog);

          // warm rim where a crest catches the low sun (sun sits right of centre)
          float sunSide = smoothstep(-0.25, 0.80, vX);
          float crest = smoothstep(0.94, 1.0, vT);
          col += mix(vec3(0.22, 0.16, 0.10), vec3(0.36, 0.18, 0.11), uMode)
               * crest * uRim * (0.25 + 0.75 * sunSide);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.z = z;
    mesh.frustumCulled = false;
    return mesh;
  }

  // Peaks are sized from the camera's angular projection: with the eye 2.2u
  // above the water, a height h at distance d reads as atan((h-2.2)/d) of
  // elevation. Targets: 13deg, 10.5deg, 8.5deg, 7.3deg, 6.4deg — each layer
  // just clearing the treeline (~6.9deg) so the nesting stays legible.
  [
    { z: -760, width: 3400, base: 60, amp: 106, seed: 11.3, colorIndex: 0, fog: 0.40, rim: 0.85 },
    { z: -580, width: 2900, base: 40, amp: 63, seed: 4.7, colorIndex: 1, fog: 0.29, rim: 0.66 },
    { z: -440, width: 2400, base: 26, amp: 39, seed: 21.9, colorIndex: 2, fog: 0.18, rim: 0.48 },
    { z: -320, width: 2000, base: 16, amp: 24, seed: 33.1, colorIndex: 3, fog: 0.09, rim: 0.30 },
    { z: -218, width: 1700, base: 10, amp: 15, seed: 8.4, colorIndex: 4, fog: 0.02, rim: 0.16 },
  ].forEach((cfg) => scene.add(makeRidge(cfg)));

  /* --------------------------------- trees -------------------------------- */

  function mergeNonIndexed(geos) {
    const positions = [];
    const normals = [];
    geos.forEach((g) => {
      const ng = g.index ? g.toNonIndexed() : g;
      positions.push(...ng.attributes.position.array);
      if (ng.attributes.normal) normals.push(...ng.attributes.normal.array);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    if (normals.length === positions.length) {
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    }
    return geo;
  }

  function makePine() {
    const parts = [];
    const trunk = new THREE.CylinderGeometry(0.05, 0.08, 0.5, 5, 1, false);
    trunk.translate(0, 0.25, 0);
    parts.push(trunk);

    [
      { y: 0.32, r: 0.44, h: 0.72 },
      { y: 0.74, r: 0.36, h: 0.66 },
      { y: 1.10, r: 0.26, h: 0.58 },
      { y: 1.42, r: 0.16, h: 0.46 },
    ].forEach(({ y, r, h }) => {
      const cone = new THREE.ConeGeometry(r, h, 7, 1, false);
      cone.translate(0, y + h * 0.5, 0);
      parts.push(cone);
    });

    return mergeNonIndexed(parts);
  }

  const pineGeo = makePine();
  const treeMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const treeData = [];
  const pushTree = (x, z, s, shade) => treeData.push({ x, z, s, shade });

  // Treeline on the opposite shore — varied heights so the crest is ragged.
  const farCount = isSmall ? 180 : 360;
  for (let i = 0; i < farCount; i++) {
    const x = -780 + (i / farCount) * 1560 + (hash1(i * 3.7) - 0.5) * 8;
    const z = -200 + (hash1(i * 1.9) - 0.5) * 24;
    const s = 7 + hash1(i * 5.1) * 11;
    pushTree(x, z, s, 0.45 + hash1(i * 9.3) * 0.4);
  }

  // Edge clusters only: the copy lives in the centre-left, so trees stay out
  // of the reading column and act as depth framing.
  const edgeCount = isSmall ? 26 : 54;
  for (let i = 0; i < edgeCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const u = hash1(i * 2.3);
    const x = side * (110 + u * 140);
    const z = -30 - hash1(i * 6.1) * 110;
    const s = 9 + hash1(i * 4.4) * 12;
    pushTree(x, z, s, 0.28 + hash1(i * 7.7) * 0.34);
  }

  // Close, very dark trunks at the extreme edges for foreground depth. They sit
  // outside the safe area so they never overlap the headline.
  const foreCount = isSmall ? 4 : 8;
  for (let i = 0; i < foreCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (30 + hash1(i * 1.7) * 22);
    const z = 2 - hash1(i * 4.9) * 12;
    const s = 15 + hash1(i * 3.3) * 9;
    pushTree(x, z, s, 0.09 + hash1(i * 8.1) * 0.12);
  }

  const trees = new THREE.InstancedMesh(pineGeo, treeMat, treeData.length);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  treeData.forEach((t, i) => {
    dummy.position.set(t.x, -1.6, t.z);
    dummy.rotation.set(0, hash1(i * 11.7) * Math.PI * 2, (hash1(i * 13.1) - 0.5) * 0.05);
    dummy.scale.set(t.s * 0.86, t.s, t.s * 0.86);
    dummy.updateMatrix();
    trees.setMatrixAt(i, dummy.matrix);
    const g = 0.062 + t.shade * 0.085;
    tint.setRGB(g * 0.60, g * 1.30, g * 0.84);
    trees.setColorAt(i, tint);
  });
  trees.instanceMatrix.needsUpdate = true;
  if (trees.instanceColor) trees.instanceColor.needsUpdate = true;
  trees.frustumCulled = false;
  scene.add(trees);

  /* --------------------------------- water -------------------------------- */

  const reflectTarget = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
  });

  const textureMatrix = new THREE.Matrix4();

  const waterUniforms = {
    tReflect: { value: reflectTarget.texture },
    uReflMatrix: { value: textureMatrix },
    uTime: { value: 0 },
    uMode: { value: 0 },
    uCam: { value: new THREE.Vector3() },
    uSunDir: { value: SUN_DIR.clone() },
    uSunA: { value: new THREE.Color(PAL.gold.sun) },
    uSunB: { value: new THREE.Color(PAL.sunset.sun) },
    uDeepA: { value: new THREE.Color(PAL.gold.deep) },
    uDeepB: { value: new THREE.Color(PAL.sunset.deep) },
    uShallowA: { value: new THREE.Color(PAL.gold.shallow) },
    uShallowB: { value: new THREE.Color(PAL.sunset.shallow) },
    uHazeA: { value: new THREE.Color(PAL.gold.haze) },
    uHazeB: { value: new THREE.Color(PAL.sunset.haze) },
  };

  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(4200, 4200, 1, 1),
    new THREE.ShaderMaterial({
      uniforms: waterUniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform mat4 uReflMatrix;
        varying vec3 vWorld;
        varying vec4 vRefl;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          vRefl = uReflMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vWorld;
        varying vec4 vRefl;
        uniform sampler2D tReflect;
        uniform float uTime, uMode;
        uniform vec3 uCam, uSunDir;
        uniform vec3 uSunA, uSunB, uDeepA, uDeepB, uShallowA, uShallowB, uHazeA, uHazeB;

        void main() {
          vec2 p = vWorld.xz;
          float t = uTime;

          // Long swell plus fine chop, summed as analytic derivatives so the
          // normal stays cheap and continuous.
          float dx = 0.0, dz = 0.0;
          dx += cos(p.x * 0.34 + t * 0.58) * 0.34 * 0.090;
          dz += cos(p.y * 0.29 - t * 0.50) * 0.29 * 0.090;
          dx += cos(p.x * 0.11 - p.y * 0.15 + t * 0.27) * 0.11 * 0.210;
          dz += cos(p.y * 0.09 + p.x * 0.13 - t * 0.23) * 0.09 * 0.210;
          dx += cos((p.x + p.y) * 1.15 + t * 1.5) * 1.15 * 0.012;
          dz += cos((p.x - p.y) * 1.35 - t * 1.8) * 1.35 * 0.012;
          dx += cos(p.x * 3.1 + t * 2.7) * 3.1 * 0.0028;
          dz += cos(p.y * 3.4 - t * 2.4) * 3.4 * 0.0028;

          vec3 n = normalize(vec3(-dx, 1.0, -dz));
          vec3 V = normalize(uCam - vWorld);
          float fres = 0.045 + 0.955 * pow(1.0 - clamp(dot(V, n), 0.0, 1.0), 3.6);

          vec2 uv = vRefl.xy / max(vRefl.w, 0.0001);
          uv += n.xz * 0.070;
          uv = clamp(uv, vec2(0.001), vec2(0.999));
          vec3 refl = texture2D(tReflect, uv).rgb;

          vec3 deep = mix(uDeepA, uDeepB, uMode);
          vec3 shallow = mix(uShallowA, uShallowB, uMode);
          vec3 sunCol = mix(uSunA, uSunB, uMode);
          vec3 haze = mix(uHazeA, uHazeB, uMode);

          float dist = length(uCam - vWorld);
          vec3 body = mix(deep, shallow, clamp(1.0 - dist / 260.0, 0.0, 1.0));
          body *= 0.88 + 0.22 * n.y;

          vec3 col = mix(body, refl, clamp(fres, 0.0, 0.93));

          // Near-field water is darkened deliberately: the lower third of the
          // frame carries the cream body copy, which needs a dark ground.
          float nearDark = 1.0 - smoothstep(4.0, 46.0, dist);
          col *= mix(1.0, 0.34, nearDark);

          // sun glitter path — tight core plus a broken sparkle field
          vec3 H = normalize(normalize(uSunDir) + V);
          float nh = max(dot(n, H), 0.0);
          col += sunCol * pow(nh, 520.0) * 1.5;
          float spread = pow(nh, 60.0);
          float chop = 0.5 + 0.5 * sin(p.x * 5.2 + t * 1.6) * sin(p.y * 4.4 - t * 1.2);
          col += sunCol * spread * (0.05 + 0.42 * chop);

          // sky-lit haze gathering toward the far bank
          float near = 1.0 - smoothstep(6.0, 150.0, dist);
          col = mix(col, haze, near * 0.42);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0;
  water.frustumCulled = false;
  scene.add(water);

  /* ---------------------------------- mist -------------------------------- */

  function radialTexture(inner, mid, outer) {
    const size = 256;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, inner);
    g.addColorStop(0.45, mid);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.NoColorSpace;
    return tex;
  }

  const mistTex = radialTexture(
    "rgba(255,255,255,0.88)",
    "rgba(255,255,255,0.34)",
    "rgba(255,255,255,0)"
  );

  const mistLayers = [];
  const mistCount = isSmall ? 7 : 12;
  for (let i = 0; i < mistCount; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      opacity: 0.11 + hash1(i * 3.3) * 0.10,
      depthWrite: false,
      color: new THREE.Color(PAL.gold.haze),
      fog: false,
    });
    const w = 170 + hash1(i * 5.5) * 260;
    const h = w * (0.18 + hash1(i * 7.7) * 0.14);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.rotation.x = -Math.PI / 2;
    // Kept below the camera so fog reads as ground mist and never veils the sky.
    mesh.position.set(
      (hash1(i * 9.1) - 0.5) * 500,
      0.10 + hash1(i * 4.4) * 0.80,
      -24 - hash1(i * 2.2) * 170
    );
    mesh.userData.baseX = mesh.position.x;
    mesh.userData.baseY = mesh.position.y;
    mesh.userData.speed = 0.3 + hash1(i * 6.6) * 0.8;
    mesh.userData.phase = hash1(i * 8.8) * Math.PI * 2;
    mesh.userData.baseOpacity = mat.opacity;
    mistLayers.push(mesh);
    scene.add(mesh);
  }

  // Low veil hugging the far waterline, where mist naturally collects.
  const shoreVeil = new THREE.Mesh(
    new THREE.PlaneGeometry(1500, 8),
    new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
      color: new THREE.Color(PAL.gold.haze),
      fog: false,
    })
  );
  shoreVeil.position.set(0, 2.1, -196);
  scene.add(shoreVeil);

  /* ------------------------------- particles ------------------------------- */

  const PCOUNT = isSmall ? 240 : 620;
  const pPos = new Float32Array(PCOUNT * 3);
  const pSeed = new Float32Array(PCOUNT);
  for (let i = 0; i < PCOUNT; i++) {
    pPos[i * 3] = (Math.random() - 0.5) * 300;
    pPos[i * 3 + 1] = Math.random() * 50 - 2;
    pPos[i * 3 + 2] = -Math.random() * 300 + 55;
    pSeed[i] = Math.random();
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));

  const particles = new THREE.Points(
    pGeo,
    new THREE.PointsMaterial({
      size: 0.32,
      map: radialTexture("rgba(255,255,255,1)", "rgba(255,242,218,0.5)", "rgba(255,236,205,0)"),
      transparent: true,
      opacity: 0.50,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      color: new THREE.Color("#ffe9c9"),
      fog: false,
    })
  );
  particles.frustumCulled = false;
  scene.add(particles);

  /* ------------------------------- reflection ------------------------------ */

  const reflCam = camera.clone();
  const normal = new THREE.Vector3(0, 1, 0);
  const view = new THREE.Vector3();
  const target = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  const rotMat = new THREE.Matrix4();
  const biasMatrix = new THREE.Matrix4().set(
    0.5, 0, 0, 0.5,
    0, 0.5, 0, 0.5,
    0, 0, 0.5, 0.5,
    0, 0, 0, 1
  );

  function updateReflectionCamera() {
    view.set(0, 0, 0).sub(camera.position).reflect(normal).negate();
    rotMat.extractRotation(camera.matrixWorld);
    lookAt.set(0, 0, -1).applyMatrix4(rotMat).add(camera.position);
    target.set(0, 0, 0).sub(lookAt).reflect(normal).negate();

    reflCam.position.copy(view);
    reflCam.up.set(0, 1, 0).applyMatrix4(rotMat).reflect(normal);
    reflCam.lookAt(target);
    reflCam.near = camera.near;
    reflCam.far = camera.far;
    reflCam.updateMatrixWorld();
    reflCam.projectionMatrix.copy(camera.projectionMatrix);

    textureMatrix.copy(biasMatrix);
    textureMatrix.multiply(reflCam.projectionMatrix);
    textureMatrix.multiply(reflCam.matrixWorldInverse);
    textureMatrix.multiply(water.matrixWorld);
  }

  /* -------------------------------- controls ------------------------------- */

  const pointer = { tx: 0, ty: 0 };
  const smooth = { x: 0, y: 0 };

  window.addEventListener(
    "pointermove",
    (e) => {
      pointer.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      pointer.ty = (e.clientY / window.innerHeight - 0.5) * 2;
    },
    { passive: true }
  );

  let scrollProgress = 0;
  const onScroll = () => {
    const max = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    scrollProgress = clamp(window.scrollY / max, 0, 1);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    reflectTarget.setSize(
      Math.max(2, Math.floor((w * renderer.getPixelRatio()) / 2)),
      Math.max(2, Math.floor((h * renderer.getPixelRatio()) / 2))
    );
  }
  window.addEventListener("resize", resize);
  resize();

  /* --------------------------------- render -------------------------------- */

  let modeValue = 0;
  let modeTarget = 0;
  window.__setSceneMode = (isSunset) => {
    modeTarget = isSunset ? 1 : 0;
  };

  const fogGold = new THREE.Color(PAL.gold.fog);
  const fogSunset = new THREE.Color(PAL.sunset.fog);
  const clearGold = new THREE.Color(PAL.gold.horizon);
  const clearSunset = new THREE.Color(PAL.sunset.horizon);
  const hazeGold = new THREE.Color(PAL.gold.haze);
  const hazeSunset = new THREE.Color(PAL.sunset.haze);

  let started = false;
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();

  function tick() {
    requestAnimationFrame(tick);

    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    const motion = reduceMotion ? 0 : 1;

    modeValue += (modeTarget - modeValue) * Math.min(1, dt * 1.5);
    if (Math.abs(modeTarget - modeValue) < 0.0004) modeValue = modeTarget;

    skyUniforms.uMode.value = modeValue;
    skyUniforms.uTime.value = t;
    waterUniforms.uMode.value = modeValue;
    waterUniforms.uTime.value = t;
    ridgeUniforms.uMode.value = modeValue;

    scene.fog.color.copy(fogGold).lerp(fogSunset, modeValue);
    renderer.setClearColor(clearGold.clone().lerp(clearSunset, modeValue), 1);

    const mistColor = hazeGold.clone().lerp(hazeSunset, modeValue);
    mistLayers.forEach((m) => m.material.color.copy(mistColor));
    shoreVeil.material.color.copy(mistColor);

    smooth.x = lerp(smooth.x, pointer.tx, 0.05);
    smooth.y = lerp(smooth.y, pointer.ty, 0.05);

    const swayX = Math.sin(t * 0.10) * 0.85 * motion;
    const swayY = Math.cos(t * 0.085) * 0.30 * motion;

    camPos.set(
      smooth.x * 1.8 + swayX,
      2.2 - smooth.y * 0.5 + swayY + scrollProgress * 1.5,
      16 - scrollProgress * 4.0
    );
    camera.position.copy(camPos);
    camLook.set(smooth.x * 0.7, 2.0 + smooth.y * 0.22 + scrollProgress * 0.85, -60);
    camera.lookAt(camLook);
    camera.updateMatrixWorld();

    waterUniforms.uCam.value.copy(camera.position);

    mistLayers.forEach((m) => {
      m.position.x = m.userData.baseX + Math.sin(t * 0.04 * m.userData.speed + m.userData.phase) * 30;
      m.position.y = m.userData.baseY + Math.sin(t * 0.11 + m.userData.phase) * 0.28;
      m.material.opacity =
        m.userData.baseOpacity * (0.72 + Math.sin(t * 0.18 + m.userData.phase) * 0.28);
    });
    shoreVeil.material.opacity = 0.26 + Math.sin(t * 0.13) * 0.06;

    const pos = pGeo.attributes.position;
    for (let i = 0; i < PCOUNT; i++) {
      const s = pSeed[i];
      let y = pos.array[i * 3 + 1] + dt * (0.28 + s * 0.8) * motion;
      if (y > 48) y = -2;
      pos.array[i * 3 + 1] = y;
      pos.array[i * 3] += Math.sin(t * 0.22 + s * 18) * dt * 0.42 * motion;
    }
    pos.needsUpdate = true;

    updateReflectionCamera();

    water.visible = false;
    particles.visible = false;
    renderer.setRenderTarget(reflectTarget);
    renderer.clear();
    renderer.render(scene, reflCam);
    renderer.setRenderTarget(null);
    water.visible = true;
    particles.visible = true;

    renderer.render(scene, camera);

    if (!started) {
      started = true;
      markReady();
    }
  }

  tick();

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clock.stop();
    else clock.start();
  });

  window.__sceneStats = () => ({
    trees: treeData.length,
    particles: PCOUNT,
    ridges: 5,
    modeValue,
  });
}
