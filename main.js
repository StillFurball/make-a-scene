import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* =====================================================================
   0. UTILITIES
   ===================================================================== */
const UP = new THREE.Vector3(0, 1, 0);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function seededRandom(seed) {
  return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
}
const rand = seededRandom(20240917);

/* =====================================================================
   1. RENDERER, SCENE, CAMERA
   ===================================================================== */
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd9a882, 320, 2900);

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 6500);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.62;   // allow low "looking-up" angles
controls.minDistance = 3;
controls.maxDistance = 2800;

/* =====================================================================
   2. SKY + LIGHTING (golden hour)
   ===================================================================== */
const SUN_DIR = new THREE.Vector3(0.78, 0.2, -0.6).normalize();

function createSkyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      sunDir:  { value: SUN_DIR },
      top:     { value: new THREE.Color(0x3a64a8) },
      horizon: { value: new THREE.Color(0xffb27a) },
      bottom:  { value: new THREE.Color(0x6e5a48) }
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 sunDir, top, horizon, bottom;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = h > 0.0 ? mix(horizon, top, pow(h, 0.5)) : mix(horizon, bottom, pow(-h, 0.35));
        float s = max(dot(d, sunDir), 0.0);
        col += vec3(1.0, 0.55, 0.25) * pow(s, 6.0) * 0.55;   // warm glow
        col += vec3(1.0, 0.85, 0.6) * pow(s, 900.0) * 6.0;   // sun disc
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
}
const skyMaterial = createSkyMaterial();
const sky = new THREE.Mesh(new THREE.SphereGeometry(3200, 48, 24), skyMaterial);
sky.renderOrder = -1;
scene.add(sky);

// Environment map (PBR reflections) baked from the same sky
{
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMaterial));
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;
  scene.environmentIntensity = 0.65;
  pmrem.dispose();
}

const hemi = new THREE.HemisphereLight(0xffd8ae, 0x2f4a22, 0.55);
const ambient = new THREE.AmbientLight(0xffe2c4, 0.12);
const sun = new THREE.DirectionalLight(0xffb06a, 3.4);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 450 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(hemi, ambient, sun, sun.target);

/* =====================================================================
   3. TRACK (1:1 Circuit de Spa-Francorchamps, 7.004 km, real elevation)
   ===================================================================== */
const TRACK_HALF_W = 6.5;   // 13 m asphalt width (real F1 Spa width)

// 1:1 GPS/metric centreline (TUMFTM/OpenStreetMap) + real EU-DEM 25m Ardennes elevation (105.8 m span).
// Centred at (0, 0), +X = East, -Z = North, clockwise from F1 Start/Finish straight:
// Start/Finish -> La Source (T1) -> Eau Rouge (T2-T3) -> Raidillon (T4) -> Kemmel Straight ->
// Les Combes & Malmedy (T5-T7) -> Bruxelles (T8) -> Speaker's Corner (T9) -> Pouhon (T10-T11) ->
// Campus/Fagnes (T12-T13) -> Stavelot (T14-T15) -> Paul Frere -> Blanchimont (T16-T17) -> Bus Stop (T18-T19).
const controlPoints = [
  [-234.9,52.2,-676.3], [-256.2,52.7,-710.1], [-277.4,52.9,-744], [-298.6,52.6,-777.9], [-319.8,52.5,-811.9], [-333.1,53,-833],
  [-346.4,54,-854.2], [-367.7,57,-888], [-389,60.6,-921.9], [-404.9,63.1,-947.3], [-417.9,64.5,-968.6], [-428.6,65,-985.5],
  [-432.8,64.9,-994.6], [-433.5,64.7,-1004.2], [-429.1,64.3,-1013.3], [-421.9,63.7,-1020.1], [-407.8,62.8,-1017.1], [-371.2,60.2,-1000.9],
  [-334.5,57.8,-985], [-298.2,55.8,-968.3], [-262.7,54,-949.8], [-228.5,52.5,-929.2], [-203.6,51.2,-912.4], [-183.4,49.4,-897.7],
  [-159.6,46.6,-879.5], [-140.7,44.1,-863.2], [-112.7,40.9,-834.7], [-85.6,38.3,-805.2], [-58.5,35.4,-775.8], [-31.5,32.7,-746.3],
  [-4.6,30.3,-716.7], [22.3,28.3,-687.2], [49.3,27.2,-657.7], [66.4,26.9,-639.5], [80.9,27,-625.7], [93.2,27.3,-617.3],
  [115.6,28.3,-606.1], [137.1,29.7,-593.2], [148.9,30.7,-584.2], [159.2,31.7,-573.4], [173.4,33.4,-552.8], [184,35.3,-530.2],
  [191.5,37.6,-506.5], [197.8,41.6,-471.9], [202.4,44.3,-452.5], [208,46.4,-438.8], [220.9,49.8,-417.3], [243.8,54.6,-384.5],
  [266.7,58.3,-351.7], [289.5,61.1,-318.9], [312.4,64.2,-286.1], [335.4,67.6,-253.4], [358,70.8,-220.4], [371.4,72.3,-199.4],
  [383.2,73.3,-177.3], [393.1,73.8,-154.3], [406.3,74.2,-116.6], [418.9,74.4,-78.7], [431.4,74.7,-40.7], [444,75.2,-2.7],
  [456.5,75.9,35.2], [469.1,77.2,73.2], [481.7,79.2,111.1], [494.3,81.6,149.1], [506.8,84.3,187.1], [519.4,87.2,225.1],
  [531.9,89.5,263], [544.4,90.7,301], [556.9,91.1,339], [569.4,91.2,377], [581.9,91.9,414.9], [594.5,93.4,452.9],
  [607,95.1,490.9], [619.6,96.4,528.9], [629.1,96.9,557.3], [633.2,96.8,571.7], [634.9,96.5,586.5], [632.7,96,601.2],
  [624.9,95.4,614], [613.9,94.9,624.1], [601.1,94.4,631.8], [589.9,94.3,641.7], [582.2,94.6,654.5], [577.9,95.4,668.8],
  [578.2,96.5,683.7], [589.1,100.3,722.2], [596.2,102.5,746.2], [603.2,104.1,770.2], [605.6,104.7,784.9], [605.3,105.2,799.8],
  [601.2,105.6,814.3], [593,105.8,826.8], [561.6,105.5,851.3], [529.7,104.1,875.4], [497.9,102.1,899.6], [466,100.1,923.8],
  [434.1,98.6,948], [402.3,97.3,972.2], [370.5,95.3,996.4], [350.3,93.5,1011.3], [337.3,92.2,1018.4], [327.7,91.2,1020.1],
  [312.5,89.7,1018.3], [298.5,88.2,1013.7], [286.1,86.7,1005.4], [276.7,85.4,993.8], [271.4,84.3,979.8], [270.8,83.7,964.9],
  [274.8,83.6,950.5], [282.9,83.9,938], [293.7,84.5,927.7], [318.9,85.8,911.5], [340.2,86.4,898.3], [361,85.7,884.5],
  [381.7,83.6,870.5], [394,82,861.9], [404.6,80.2,851.5], [412.1,78.4,838.5], [415.2,76.6,823.9], [414,74.7,809.1],
  [406.5,71.7,785.2], [391.9,66.7,748], [377.6,61.9,710.7], [363.8,57.3,673.1], [352.1,53.4,634.9], [342.4,50.7,596.1],
  [333.7,48.2,557.1], [325,45.8,518.1], [316.3,43.5,479], [307.6,41.1,440], [299.3,38.8,400.9], [293.9,37.4,376.4],
  [287.5,36.2,357.6], [280.7,35.2,344.3], [272,34.1,332.1], [261.5,32.9,321.4], [249.4,31.7,312.6], [231.4,29.8,303.8],
  [217.1,28.4,299.5], [177.2,24.4,297.2], [152.3,22.1,296.4], [127.3,20,298], [102.9,18.3,303.2], [79.9,16.9,312.7],
  [58.9,15.9,326.2], [40.3,15,342.9], [24.6,14.2,362.3], [12.2,13.4,383.9], [2.8,12.7,407], [-10.1,11.7,444.9],
  [-23.7,11.2,482.5], [-37.1,11.5,520.2], [-50.5,12.6,557.9], [-64,14.1,595.5], [-77.4,16.1,633.2], [-90.9,18.1,670.8],
  [-99.9,18.7,694.1], [-107.4,18.6,707], [-117.1,18.1,718.4], [-128.9,17.4,727.6], [-142.4,16.5,734.1], [-156.9,15.5,737.5],
  [-171.9,14.4,737.6], [-195.8,12.8,730.8], [-209.5,11.9,724.9], [-231.2,10.6,712.3], [-245.1,9.9,707], [-259.9,9.4,704.7],
  [-274.9,9.1,704.9], [-289.3,8.9,708.8], [-302.7,9,715.5], [-314.7,9.3,724.5], [-324.5,9.6,735.7], [-344.7,10.6,770.2],
  [-364.3,11.2,805.1], [-384.7,11.7,839.4], [-405.1,12.4,873.9], [-417.5,12.7,895.6], [-425.4,12.6,908.2], [-435.1,12.1,919.5],
  [-448,11.3,927.3], [-462.4,10,930.3], [-477.4,8.6,928.8], [-491.3,7,923.6], [-524.7,3,901.6], [-545.7,1.2,888],
  [-566.6,0.2,874.3], [-587.7,0.1,861], [-599.8,0.5,852], [-610.4,1.2,841.6], [-619.2,2.4,829.4], [-626.1,3.8,816.1],
  [-631.2,5.4,802.1], [-634.2,7,787.4], [-634.9,8.4,772.4], [-632.9,9.6,757.6], [-625.9,10.8,733.6], [-618.2,11.1,709.8],
  [-609.9,10.8,686.3], [-600.3,10.3,663.2], [-589,9.9,640.9], [-576.1,10.1,619.5], [-561.9,10.9,599], [-536.8,13.3,567.9],
  [-509.9,16,538.3], [-482.9,18,508.8], [-465.4,18.7,491], [-446.7,19.1,474.4], [-426.8,19.4,459.3], [-393,19.9,438],
  [-358.2,20.5,418.3], [-323.5,21.7,398.4], [-289,23.4,378.2], [-253.8,25.3,359.1], [-232.4,26.2,346.2], [-212.3,26.8,331.5],
  [-193.6,27.4,315], [-176.2,28,297], [-160.2,29,277.8], [-145.9,30.4,257.3], [-134,32.2,235.4], [-120,34.5,203.3],
  [-110.7,35.6,180.1], [-101.4,35.8,156.9], [-92,35,133.8], [-77,32.4,96.7], [-67.9,30.7,73.3], [-62.3,29.5,49.2],
  [-60.6,29.3,24.1], [-62,29.8,9.2], [-68.3,31.3,-14.8], [-83.1,34.5,-52], [-98.9,36.9,-88.8], [-114.6,38.4,-125.5],
  [-130.2,40.2,-162.4], [-145.8,42.3,-199.2], [-155.2,43.7,-222.3], [-163.3,44.9,-246], [-169.7,46.2,-270.1], [-177.5,48.1,-309.3],
  [-183.1,49.1,-348.9], [-187.8,49.3,-388.6], [-191.4,49.1,-418.4], [-194.5,48.2,-443.2], [-197.5,46.6,-468], [-199.4,45.3,-482.9],
  [-199.5,44.4,-492.8], [-195.6,43.4,-502], [-186.9,42.5,-505.9], [-171.9,41.4,-505.8], [-156.7,40.7,-503.4], [-148.1,40.6,-506.5],
  [-141.8,40.7,-514.5], [-139.7,41.1,-523.8], [-151.9,43,-545.4], [-173.4,46.6,-579.2], [-194.8,49.6,-612.9], [-216.2,51.4,-646.7]
].map(p => new THREE.Vector3(...p));

// Catmull-Rom is only C1: its curvature, and with it a car's yaw rate, jumps at every control point.
// Resampling every ~2 m and averaging neighbours gives a centreline whose curvature changes smoothly.
const curve = (() => {
  const rough = new THREE.CatmullRomCurve3(controlPoints, true, 'centripetal');
  rough.arcLengthDivisions = 40000;
  const M = Math.round(rough.getLength() / 2);
  let pts = rough.getSpacedPoints(M).slice(0, M);
  for (let pass = 0; pass < 8; pass++) {
    pts = pts.map((p, i) => p.clone().add(pts[(i + M - 1) % M]).add(pts[(i + 1) % M]).divideScalar(3));
  }
  const c = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  c.arcLengthDivisions = 40000;   // fine arc-length lookup across the full 7 km circuit
  return c;
})();
const N = Math.round(curve.getLength() / 10) * 10;   // ~1 m per sample, a multiple of 10 for the racing-line solver

// Sample frames: p (point), t (tangent), x (lateral, horizontal), y (surface normal), dist (arc length)
const samples = [];
{
  let acc = 0;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u).normalize();
    const x = new THREE.Vector3().crossVectors(UP, t).normalize();
    const y = new THREE.Vector3().crossVectors(t, x).normalize();
    if (i > 0) acc += p.distanceTo(samples[i - 1].p);
    samples.push({ p, t, x, y, dist: acc });
  }
}
const TRACK_LEN = samples[N].dist;

// Fast 2D spatial hash over track samples so terrain & forest queries stay O(1) across 7,000 samples
const trackGrid = (() => {
  const CELL = 40, map = new Map();
  const key = (cx, cz) => cx * 4096 + cz;
  for (let i = 0; i < N; i++) {
    const p = samples[i].p, k = key(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
    let bucket = map.get(k);
    if (!bucket) { bucket = []; map.set(k, bucket); }
    bucket.push(i);
  }
  return { CELL, map, key };
})();

function nearestTrack(x, z, exact = false) {
  const { CELL, map, key } = trackGrid;
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  let best = Infinity, bi = -1;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      const bucket = map.get(key(cx + dx, cz + dz));
      if (!bucket) continue;
      for (let k = 0; k < bucket.length; k++) {
        const i = bucket[k], p = samples[i].p;
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < best) { best = d; bi = i; }
      }
    }
  }
  if (bi >= 0) return { d: Math.sqrt(best), y: samples[bi].p.y, i: bi };
  if (!exact) return { d: 999, y: 0, i: 0 };
  for (let i = 0; i < N; i += 3) {
    const p = samples[i].p, d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < best) { best = d; bi = i; }
  }
  const c = bi;
  for (let k = -3; k <= 3; k++) {
    const i = (c + k + N) % N, p = samples[i].p, d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < best) { best = d; bi = i; }
  }
  return { d: Math.sqrt(best), y: samples[bi].p.y, i: bi };
}

// Frame at an arbitrary distance along the track (for cars)
function frameAt(dist) {
  const u = (((dist % TRACK_LEN) + TRACK_LEN) % TRACK_LEN) / TRACK_LEN;
  const p = curve.getPointAt(u);
  const t = curve.getTangentAt(u).normalize();
  const x = new THREE.Vector3().crossVectors(UP, t).normalize();
  const y = new THREE.Vector3().crossVectors(t, x).normalize();
  return { p, t, x, y };
}

// Put an object on the track surface, facing down the track (local +Z = direction of travel)
const basis = new THREE.Matrix4();
function placeOnTrack(obj, dist, lat = 0, lift = 0) {
  const f = frameAt(dist);
  obj.position.copy(f.p).addScaledVector(f.x, lat).addScaledVector(f.y, lift);
  obj.quaternion.setFromRotationMatrix(basis.makeBasis(f.x, f.y, f.t));
  return f;
}

// Signed centreline horizontal curvature (+ = left-hander toward +x) and adaptive guardrail offsets
// so barriers pull in tightly on hairpin/chicane apexes (La Source, Bus Stop) and never fold over themselves
const RAIL_BASE = TRACK_HALF_W + 8.5;
const RAIL_MIN = TRACK_HALF_W + 1.4;
const railOffsets = (() => {
  const ds = TRACK_LEN / N;
  const cKappa = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = samples[(i - 4 + N) % N].t, b = samples[(i + 4) % N].t;
    const d = Math.atan2(b.x, b.z) - Math.atan2(a.x, a.z);
    cKappa[i] = Math.atan2(Math.sin(d), Math.cos(d)) / (8 * ds);
  }
  const buildSide = side => {
    const raw = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const kIn = side * cKappa[i];
      raw[i] = kIn > 1e-4 ? Math.max(RAIL_MIN, Math.min(RAIL_BASE, (1 / kIn) * 0.68)) : RAIL_BASE;
    }
    let offs = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      let m = RAIL_BASE;
      for (let j = -12; j <= 12; j++) m = Math.min(m, raw[(i + j + N) % N]);
      offs[i] = m;
    }
    for (let p = 0; p < 16; p++) {
      const next = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        let s = 0;
        for (let j = -8; j <= 8; j++) s += offs[(i + j + N) % N];
        next[i] = Math.min(raw[i], s / 17);
      }
      offs = next;
    }
    return offs;
  };
  return { left: buildSide(1), right: buildSide(-1) };
})();
const railOff = (side, i) => (side > 0 ? railOffsets.left : railOffsets.right)[((i % N) + N) % N];

// Where the curvature is high we place kerbs (covers La Source, Eau Rouge/Raidillon, Les Combes, Pouhon, Bus Stop, etc.)
const kerbMask = new Array(N).fill(false);
{
  const a = new THREE.Vector2(), b = new THREE.Vector2();
  for (let i = 0; i < N; i++) {
    const s0 = samples[i].t, s1 = samples[(i + 10) % N].t;
    a.set(s0.x, s0.z).normalize(); b.set(s1.x, s1.z).normalize();
    if (Math.acos(Math.min(1, a.dot(b))) > 0.06) {
      for (let k = -14; k <= 24; k++) kerbMask[(i + k + N) % N] = true;
    }
  }
}

// Generic ribbon builder along the track; edge(sample, side, index) returns a Vector3
function buildStrip({ edge, filter = null, color = null, vScale = 10 }) {
  const pos = [], uv = [], col = [];
  const push = v => pos.push(v.x, v.y, v.z);
  for (let i = 0; i < N; i++) {
    if (filter && !filter(i)) continue;
    const j = (i + 1) % N;
    const a = samples[i], b = samples[i + 1];
    const a0 = edge(a, 0, i), a1 = edge(a, 1, i), b0 = edge(b, 0, j), b1 = edge(b, 1, j);
    push(a0); push(b0); push(a1); push(a1); push(b0); push(b1);
    const va = a.dist / vScale, vb = b.dist / vScale;
    uv.push(0, va, 0, vb, 1, va, 1, va, 0, vb, 1, vb);
    if (color) { const c = color(i, a); for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (color) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
// Flat ribbon between lateral offsets o0 < o1, with lift (height) l0 / l1
const flatEdge = (o0, o1, l0 = 0, l1 = l0) => (s, side) =>
  s.p.clone().addScaledVector(s.x, side ? o1 : o0).addScaledVector(s.y, side ? l1 : l0);
// Vertical ribbon at lateral offset o (number or fn(i)) from height h0 to h1
const wallEdge = (o, h0, h1) => (s, side, i) =>
  s.p.clone().addScaledVector(s.x, typeof o === 'function' ? o(i) : o).addScaledVector(UP, side ? h1 : h0);

// --- Procedural asphalt textures (color + roughness for wet-ish sheen on the racing line)
function asphaltTextures() {
  const S = 1024;
  const cCol = document.createElement('canvas'), cRgh = document.createElement('canvas');
  cCol.width = cCol.height = cRgh.width = cRgh.height = S;
  const gc = cCol.getContext('2d'), gr = cRgh.getContext('2d');
  const ic = gc.createImageData(S, S), ir = gr.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const u = x / S;
      const rubber = Math.exp(-Math.pow((u - 0.5) / 0.2, 2));     // darker rubbered racing line
      const n = (Math.random() - 0.5) * 34 + (Math.random() < 0.02 ? 40 : 0);
      const v = Math.max(0, Math.min(255, 62 - rubber * 14 + n));
      ic.data[i] = v; ic.data[i + 1] = v; ic.data[i + 2] = v + 3; ic.data[i + 3] = 255;
      const r = Math.max(0, Math.min(255, 215 - rubber * 90 + (Math.random() - 0.5) * 60));
      ir.data[i] = ir.data[i + 1] = ir.data[i + 2] = r; ir.data[i + 3] = 255;
    }
  }
  gc.putImageData(ic, 0, 0); gr.putImageData(ir, 0, 0);
  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = new THREE.CanvasTexture(cRgh);
  for (const t of [map, roughnessMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  }
  return { map, roughnessMap, bumpMap: roughnessMap, bumpScale: 0.5 };   // same grain doubles as surface relief
}

// Tiling grain multiplied over the grass colours so turf stays crisp up close
function grassTexture(repeat) {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d'), im = g.createImageData(S, S);
  for (let i = 0; i < S * S * 4; i += 4) {
    const v = 195 + Math.random() * 60;
    im.data[i] = v * 0.94; im.data[i + 1] = v; im.data[i + 2] = v * 0.88; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

function createTrack() {
  const group = new THREE.Group();
  const W = TRACK_HALF_W;

  // Road surface
  const road = new THREE.Mesh(
    buildStrip({ edge: flatEdge(-W, W), vScale: 12 }),
    new THREE.MeshStandardMaterial({ ...asphaltTextures(), roughness: 1, metalness: 0.08 })
  );
  road.receiveShadow = true;
  group.add(road);

  // Iconic Spa red/yellow kerbs (raised on the outer edge)
  const red = new THREE.Color(0xd41c1c), yellow = new THREE.Color(0xf2c200);
  const kerbColor = (i, s) => (Math.floor(s.dist / 1.6) % 2 ? red : yellow);
  const kerbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05 });
  for (const side of [-1, 1]) {
    const edge = side < 0 ? flatEdge(-W - 0.05, -W + 1.0, 0.07, 0.015) : flatEdge(W - 1.0, W + 0.05, 0.015, 0.07);
    const kerb = new THREE.Mesh(buildStrip({ edge, filter: i => kerbMask[i], color: kerbColor }), kerbMat);
    kerb.receiveShadow = true;
    group.add(kerb);
  }

  // White edge lines (where there are no kerbs)
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.6 });
  for (const side of [-1, 1]) {
    const o0 = side < 0 ? -W + 0.25 : W - 0.5, o1 = o0 + 0.25;
    const line = new THREE.Mesh(buildStrip({ edge: flatEdge(o0, o1, 0.012), filter: i => !kerbMask[i] }), lineMat);
    line.receiveShadow = true;
    group.add(line);
  }

  // Grass shoulders sloping down to the terrain (clamped inside tight apex barriers so they never fold)
  const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x4f7d33, roughness: 0.95, map: grassTexture(1) });
  for (const side of [-1, 1]) {
    const edge = (s, sd, i) => {
      const out = Math.min(W + 4, railOff(side, i) + 0.3);
      const lat = side < 0 ? (sd ? -W : -out) : (sd ? out : W);
      const lift = (side < 0 ? !sd : sd) ? -0.38 : -0.01;
      return s.p.clone().addScaledVector(s.x, lat).addScaledVector(s.y, lift);
    };
    const sh = new THREE.Mesh(buildStrip({ edge, vScale: 4 }), shoulderMat);
    sh.receiveShadow = true;
    group.add(sh);
  }

  // Armco guardrails + posts (adaptive offset follows tight inner apexes cleanly). None on the drivers' right from
  // the Bus Stop exit to where the pit exit rejoins on the way down to Eau Rouge: the pit complex's walls (3d) are there.
  const railMat = new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 0.85, roughness: 0.32, side: THREE.DoubleSide });
  const postGeo = new THREE.BoxGeometry(0.12, 0.9, 0.12);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x8a8d92, metalness: 0.6, roughness: 0.5 });
  const POST_STEP = 6;
  const posts = new THREE.InstancedMesh(postGeo, postMat, Math.ceil(N / POST_STEP) * 2);
  let pi = 0;
  const m = new THREE.Matrix4();
  const railHere = (side, i) => side > 0 || (samples[i].dist < TRACK_LEN - 232 && samples[i].dist > 660);
  for (const side of [-1, 1]) {
    const offFn = i => side * railOff(side, i);
    for (const [h0, h1] of [[0.12, 0.42], [0.5, 0.8]]) {
      const rail = new THREE.Mesh(buildStrip({ edge: wallEdge(offFn, h0 - 0.35, h1 - 0.35), filter: i => railHere(side, i) }), railMat);
      rail.castShadow = rail.receiveShadow = true;
      group.add(rail);
    }
    for (let i = 0; i < N; i += POST_STEP) {
      if (!railHere(side, i)) continue;
      const s = samples[i];
      const off = side * railOff(side, i);
      const p = s.p.clone().addScaledVector(s.x, off - side * 0.1);
      p.y += -0.35 + 0.45;
      m.makeRotationY(Math.atan2(s.t.x, s.t.z)).setPosition(p);
      posts.setMatrixAt(pi++, m);
    }
  }
  posts.count = pi;
  posts.castShadow = true;
  group.add(posts);

  return group;
}
scene.add(createTrack());

/* ---------- 3b. Start line, grid slots, light gantry ---------- */
const GRID_I = 0;   // F1 Start/Finish straight between Bus Stop chicane and La Source (T1)
const GRID_DIST = samples[GRID_I].dist;
const GRID_SLOTS = [0, 1, 2, 3].map(k => ({ dist: GRID_DIST - 6 - k * 8, lat: k % 2 ? 2.5 : -2.5 }));   // staggered 2-wide
const startLights = [];                         // one material per red light, switched in the loop
{
  const paint = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
  const mark = (w, len, dist, lat, mat = paint) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2), mat);
    placeOnTrack(m, dist, lat, 0.02);
    m.receiveShadow = true;
    scene.add(m);
  };
  // chequered start/finish line: 24 x 2 squares of 0.75 m
  const c = document.createElement('canvas'); c.width = 24; c.height = 2;
  const g = c.getContext('2d');
  for (let i = 0; i < 48; i++) { g.fillStyle = (i + (i >= 24)) % 2 ? '#f3f1ec' : '#111'; g.fillRect(i % 24, i >= 24, 1, 1); }
  const chequer = new THREE.CanvasTexture(c);
  chequer.colorSpace = THREE.SRGBColorSpace; chequer.magFilter = THREE.NearestFilter;
  mark(TRACK_HALF_W * 2, 1.5, GRID_DIST, 0, new THREE.MeshStandardMaterial({ map: chequer, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
  for (const s of GRID_SLOTS) {
    mark(2.8, 0.18, s.dist + 3.0, s.lat);
    for (const sx of [-1, 1]) mark(0.18, 1.6, s.dist + 2.3, s.lat + sx * 1.31);
  }

  // gantry 10 m past the line, lights facing the grid (local -Z)
  const gantry = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0x3c424b, metalness: 0.7, roughness: 0.4 });
  const box = (w, h, d, x, y, z, mat = steel) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = true; gantry.add(m);
  };
  const GX = TRACK_HALF_W + 1.2;
  for (const sx of [-1, 1]) box(0.35, 9, 0.35, sx * GX, 3.5, 0);
  box(GX * 2, 0.5, 0.5, 0, 7.6, 0);
  box(GX * 2, 0.12, 0.12, 0, 6.9, 0);
  box(4.4, 1.0, 0.3, 0, 6.3, -0.15, new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.5 }));
  for (let k = 0; k < 5; k++) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x1a0000, emissive: 0xff1a1a, emissiveIntensity: 0 });
    startLights.push(mat);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.27, 20, 12), mat);
    bulb.position.set((2 - k) * 0.82, 6.3, -0.32);   // +x is the drivers' left, so light 1 is on their left
    gantry.add(bulb);
  }
  placeOnTrack(gantry, GRID_DIST + 10);
  scene.add(gantry);
}

/* ---------- 3c. DRS Activation Zones (Kemmel Straight & Start/Finish Straight) ---------- */
// Official Spa-Francorchamps DRS zones: Kemmel Straight (after Raidillon -> Les Combes) & Start/Finish (after Bus Stop -> La Source)
const DRS_ZONES = [
  { name: 'Kemmel Straight', start: 1480, end: 2330 },
  { name: 'Start/Finish',    start: 6865, end: 310  }
];
function inDrsZone(dist) {
  const d = ((dist % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;
  return DRS_ZONES.some(z => z.start < z.end ? (d >= z.start && d <= z.end) : (d >= z.start || d <= z.end));
}
{
  const drsLineMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ea, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 });
  // Painted tarmac "DRS" stencil texture
  const stencilCanvas = document.createElement('canvas');
  stencilCanvas.width = 512; stencilCanvas.height = 160;
  const sg = stencilCanvas.getContext('2d');
  sg.fillStyle = '#00e676'; sg.fillRect(16, 12, 480, 14); sg.fillRect(16, 134, 480, 14);
  sg.fillStyle = '#f4f2ea'; sg.font = '800 104px "Barlow Condensed", sans-serif';
  sg.textAlign = 'center'; sg.textBaseline = 'middle';
  sg.fillText('DRS', 256, 82);
  const stencilTex = new THREE.CanvasTexture(stencilCanvas);
  stencilTex.colorSpace = THREE.SRGBColorSpace;
  stencilTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const stencilMat = new THREE.MeshStandardMaterial({
    map: stencilTex, transparent: true, alphaTest: 0.1, roughness: 0.6,
    polygonOffset: true, polygonOffsetFactor: -2
  });

  // Trackside FIA DRS activation board texture
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 256; signCanvas.height = 128;
  const bg = signCanvas.getContext('2d');
  bg.fillStyle = '#11161d'; bg.fillRect(0, 0, 256, 128);
  bg.strokeStyle = '#00e676'; bg.lineWidth = 10; bg.strokeRect(5, 5, 246, 118);
  bg.fillStyle = '#00e676'; bg.fillRect(0, 0, 256, 22);
  bg.fillStyle = '#ffffff'; bg.font = '800 76px "Barlow Condensed", sans-serif';
  bg.textAlign = 'center'; bg.textBaseline = 'middle';
  bg.fillText('DRS', 128, 76);
  const signTex = new THREE.CanvasTexture(signCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  signTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 });
  const signBackMat = new THREE.MeshStandardMaterial({ color: 0x1b2028, roughness: 0.7 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x6f7680, metalness: 0.7, roughness: 0.4 });
  const boardMats = [signBackMat, signBackMat, signBackMat, signBackMat, signBackMat, signMat];

  for (const z of DRS_ZONES) {
    // White activation line across the asphalt + tarmac DRS stencil just past the line
    const line = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_HALF_W * 2, 0.5).rotateX(-Math.PI / 2), drsLineMat);
    placeOnTrack(line, z.start, 0, 0.02);
    line.receiveShadow = true;
    scene.add(line);

    const stencil = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.8).rotateX(-Math.PI / 2).rotateY(Math.PI), stencilMat);
    placeOnTrack(stencil, z.start + 3.2, 0, 0.022);
    stencil.receiveShadow = true;
    scene.add(stencil);

    // Twin trackside DRS activation signboards facing oncoming cars (-Z)
    const idx = Math.round((((z.start % TRACK_LEN) + TRACK_LEN) % TRACK_LEN) / (TRACK_LEN / N)) % N;
    for (const side of [-1, 1]) {
      const sign = new THREE.Group();
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8), postMat);
      post.position.y = 1.0; post.castShadow = true; sign.add(post);
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.95, 0.08), boardMats);
      board.position.y = 2.05; board.castShadow = true; sign.add(board);
      placeOnTrack(sign, z.start, side * (railOff(side, idx) - 0.35), -0.35);
      scene.add(sign);
    }
  }
}

/* ---------- 3d. Pit lane, pit wall and F1 pit building (Spa's real layout) ---------- */
// Surveyed, not guessed: OpenStreetMap's pit lane (way 323851541) and its walls, and the "Stand F1" footprint of the
// Walloon PICC survey, fitted onto this centreline (2.3 deg, scale 1.0008, 0.3 m median residual). Track coordinates:
// a = metres along the lap from the start line (negative before it), l = metres to the drivers' left. The pits are on
// the drivers' right (l < 0), in the V between the straight and the run down from La Source:
//  - pit entry: splits off to the right 225 m before the line, at the exit of the Bus Stop, and runs between two
//    walls 6-7 m apart, 20-31 m right of the centreline, until it opens into the pit lane
//  - pit wall: 0.5 m of concrete centred 9.7 m right of the centreline, behind 3 m of grass, 1.3 m high with 2.4 m
//    glazed debris panels on steel posts; behind it a 2.3 m platform carries the team stands
//  - pit lane: 14.3 m from the platform kerb to the garage doors: a 6.3 m fast lane, the red-and-white divider,
//    then the working lane with each team's pit box
//  - pit building: 297.5 m long with 36 garages (12 x 3) under two floors that overhang the doors by 1.2 m, and by
//    4.1 m along the middle 83 m; stair towers behind; 12.8 m high, each garage level, so it steps up the 5 % climb
//  - pit exit: curves inside La Source between walls and runs down beside the track, rejoining it 548 m after the line
const PIT = (() => {
  const pl = pts => a => {                                  // piecewise-linear [a, l] line
    if (a <= pts[0][0]) return pts[0][1];
    for (let k = 1; k < pts.length; k++) {
      if (a <= pts[k][0]) { const [a0, l0] = pts[k - 1], [a1, l1] = pts[k]; return l0 + (l1 - l0) * (a - a0) / (a1 - a0); }
    }
    return pts[pts.length - 1][1];
  };
  const P = {
    entry: pl([[-225.3, 0.64], [-214, -1.9], [-204.9, -3.51], [-199.5, -8.21], [-196.7, -11.06], [-194.5, -14.07],
      [-192.4, -16.43], [-191, -17.86], [-189.2, -19.03], [-187.8, -20.63], [-185.3, -21.69], [-184.3, -22.51],
      [-182.2, -23.49], [-179.9, -23.96]]),                                        // pit entry's driving line
    // walls by their centre lines: the entry's inner wall, which becomes the pit wall, and the entry's outer wall
    inner: pl([[-181, -20.3], [-180, -21], [-177, -21.3], [-175, -21.4], [-167, -21.8], [-148, -23.1], [-117, -23.6],
      [-84, -23.7], [-75, -23], [-26, -12.1], [-15.2, -9.7], [127.3, -9.71], [372.7, -8.95]]),
    outer: pl([[-188, -24.2], [-186, -25.2], [-183, -26.6], [-180, -27.4], [-178, -28.1], [-175, -28.1], [-168, -28.7],
      [-137, -29.8], [-96, -30.9], [-76, -29.7], [-58, -26.7], [-38, -21.8]]),
    kerb: pl([[-26, -12.35], [127.1, -11.96], [325.7, -12.78], [333, -14.49]]),    // platform kerb, then the exit's inner wall face
    exitOuter: pl([[278.4, -25.69], [305.1, -18.96], [312.6, -18.72], [323.2, -18.77], [328.9, -19.52], [333.2, -21.62]]),
    merge: pl([[453.3, -17.16], [458.6, -12.45], [465.3, -9.34], [474.3, -7.99], [483.8, -7.31], [497.7, -6.67],
      [512.7, -6.7], [527.8, -6.04], [548.3, -1.9]]),                              // pit exit's driving line after La Source
    mergeOuter: pl([[456.4, -19], [461.4, -16.46], [464.7, -15.89], [522.4, -13.97], [542, -13.36], [562, -13.1],
      [576.6, -12.54], [599.3, -12.57], [622.2, -12.71], [635.3, -13.22], [649.8, -15.18], [660.3, -15.55]]),
    // scene x, z: La Source's inner wall on from the pit wall (a = 372.7), and the pit exit's line inside the hairpin
    apex: [[-424.41, -998.05], [-425.56, -1001.04], [-424.7, -1003.76], [-422.86, -1005.82], [-419.58, -1006.69],
      [-417.01, -1006.25], [-393.03, -996.89]],
    hairpin: [[-395.6, -973.11], [-394.26, -977.36], [-391.77, -981.5], [-387.73, -984.9]],
    garage: -26.8, A0: -24.9, A1: 272.6, BAYS: 36,
    // team colours in championship order, champions nearest the start line; garages 31-36 are spare
    teams: [0x00d2be, 0xc8000f, 0x1b2f7a, 0xffd200, 0xc6cacd, 0xff8000, 0xf28cbf, 0x8e1020, 0x2156a8, 0xf3f4f5]
  };
  P.BAY = (P.A1 - P.A0) / P.BAYS;
  P.teamAt = k => P.A0 + (3 * k + 1.5) * P.BAY;                                    // middle of team k's three garages
  // paved edges: entry and pit lane (a = -207 .. 333), and the run beside the track after La Source (456 .. 660.3)
  P.left = a => a < -181 ? Math.min(P.entry(a) + 3.15, -6.6) : a < -26 ? P.inner(a) - 0.25 : P.kerb(a);
  P.right = a => a < -181 ? Math.min(P.entry(a) - 3.15, P.left(a)) : a <= -38 ? P.outer(a) + 0.25
    : a < P.A0 ? lerp(P.outer(-38) + 0.25, P.garage, (a + 38) / (P.A0 + 38)) : a <= 278.4 ? P.garage : P.exitOuter(a) + 0.25;
  P.left2 = a => a < 548.3 ? Math.min(P.merge(a) + 3.3, -6.6) : -6.6;
  P.right2 = a => P.mergeOuter(a) + 0.25;
  return P;
})();

// Track coordinates of a point against one stretch of the lap only (a0 < a1, metres from the start line), where
// nearestTrack could pick another stretch: { a, l, y, d } from the nearest centreline sample in it
function legCoords(x, z, a0, a1) {
  const ds = TRACK_LEN / N, i0 = Math.round(a0 / ds), n = Math.round((a1 - a0) / ds);
  const at = k => samples[(((i0 + k) % N) + N) % N];
  let best = Infinity, bk = 0;
  const test = k => { const p = at(k).p, d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; bk = k; } };
  for (let k = 0; k <= n; k += 6) test(k);
  for (let k = Math.max(0, bk - 6), k1 = Math.min(n, bk + 6); k <= k1; k++) test(k);
  const s = at(bk), dx = x - s.p.x, dz = z - s.p.z;
  return { a: (i0 + bk) * ds + (dx * s.t.x + dz * s.t.z) / Math.hypot(s.t.x, s.t.z), l: dx * s.x.x + dz * s.x.z, y: s.p.y, d: Math.sqrt(best) };
}

// Flat-shaded quads gathered into one mesh per material, with vertex colours and uvs (world-planar unless given)
function quadSink(uvScale = 1) {
  const pos = [], nrm = [], col = [], uvs = [], e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();
  const TRI = [0, 1, 2, 0, 2, 3];
  return {
    // corners a b c d counter-clockwise seen from the front; uv: [ua, va, ub, vb, uc, vc, ud, vd]
    quad(a, b, c, d, color, uv = null) {
      n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
      if (n.lengthSq() < 1e-12) n.crossVectors(e1.subVectors(c, a), e2.subVectors(d, a));
      if (n.lengthSq() < 1e-12) return;                                           // zero-width strip
      n.normalize();
      const v = [a, b, c, d];
      for (const k of TRI) {
        pos.push(v[k].x, v[k].y, v[k].z); nrm.push(n.x, n.y, n.z); col.push(color.r, color.g, color.b);
        uvs.push(uv ? uv[2 * k] : v[k].x * uvScale, uv ? uv[2 * k + 1] : v[k].z * uvScale);
      }
    },
    mesh(material, shadows = true) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      const m = new THREE.Mesh(g, material);
      m.castShadow = shadows; m.receiveShadow = true;
      return m;
    }
  };
}

// Stations every ds metres along the track: { a, p, x }, x the horizontal unit vector to the drivers' left
function trackStations(a0, a1, ds) {
  const n = Math.max(1, Math.ceil((a1 - a0) / ds)), out = [];
  for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n, f = frameAt(a); out.push({ a, p: f.p, x: f.x }); }
  return out;
}

// Sweep a cross-section [[l, h], ...] (l to the left of each station, h above it) along stations. List it clockwise
// in (l, h), so faces point to the right of the listing direction; cols colours each segment (or all of them), and
// caps closes the ends of a four-point section.
function sweep(sink, stations, section, cols, caps = false) {
  const colAt = j => Array.isArray(cols) ? cols[Math.min(j, cols.length - 1)] : cols;
  let prev = null;
  stations.forEach((st, k) => {
    const pts = section(st).map(([l, h]) => new THREE.Vector3(st.p.x + st.x.x * l, st.p.y + h, st.p.z + st.x.z * l));
    if (prev) for (let j = 0; j + 1 < pts.length; j++) sink.quad(prev[j], pts[j], pts[j + 1], prev[j + 1], colAt(j));
    if (caps && pts.length === 4 && k === 0) sink.quad(pts[0], pts[1], pts[2], pts[3], colAt(0));
    if (caps && pts.length === 4 && k === stations.length - 1) sink.quad(pts[3], pts[2], pts[1], pts[0], colAt(0));
    prev = pts;
  });
}

// Level box from a0 to a1 along the track and l0 to l1 across it (l0 < l1), absolute heights y0 to y1. faces colours
// the sides { f: +l, b: -l, t: top, u: underside, s: a0 end, e: a1 end }; missing ones are left open. uv.f and uv.b
// map the front and back faces: [u at a0, u at a1, v at y0, v at y1].
function trackBox(sink, a0, a1, l0, l1, y0, y1, faces, uv = {}, f0 = frameAt(a0), f1 = frameAt(a1)) {
  const V = (f, l, y) => new THREE.Vector3(f.p.x + f.x.x * l, y, f.p.z + f.x.z * l);
  const A = V(f0, l0, y0), B = V(f0, l0, y1), C = V(f0, l1, y1), D = V(f0, l1, y0);
  const E = V(f1, l0, y0), F = V(f1, l0, y1), G = V(f1, l1, y1), H = V(f1, l1, y0);
  const f = uv.f, b = uv.b;
  if (faces.f) sink.quad(D, C, G, H, faces.f, f && [f[0], f[2], f[0], f[3], f[1], f[3], f[1], f[2]]);
  if (faces.b) sink.quad(A, E, F, B, faces.b, b && [b[0], b[2], b[1], b[2], b[1], b[3], b[0], b[3]]);
  if (faces.t) sink.quad(B, F, G, C, faces.t);
  if (faces.u) sink.quad(A, D, H, E, faces.u);
  if (faces.s) sink.quad(A, B, C, D, faces.s);
  if (faces.e) sink.quad(E, H, G, F, faces.e);
}

// Garage fronts and glazing for the whole building, one 112 px column per garage (12.8 m tall). Garage i is drawn
// from the right, as the pit lane sees it; garages 31-36, which no team uses, have their shutters down.
function pitFacadeTexture() {
  const BW = 112, H = 448, M = H / 12.8, W = BW * PIT.BAYS, rnd = seededRandom(1950);
  const cc = document.createElement('canvas');
  cc.width = W; cc.height = H;
  const g = cc.getContext('2d', { willReadFrequently: true });   // a CPU canvas: drawn here, uploaded once as is
  const rect = (x, h0, w, h1, fill) => { g.fillStyle = fill; g.fillRect(x, H - h1 * M, w, (h1 - h0) * M); };   // h0..h1: metres above the floor
  const glazing = (x0, h0, h1) => {
    const grad = g.createLinearGradient(0, H - h1 * M, 0, H - h0 * M);
    grad.addColorStop(0, '#8aa2b4'); grad.addColorStop(0.55, '#4b6273'); grad.addColorStop(1, '#2b3946');
    g.fillStyle = grad; g.fillRect(x0, H - h1 * M, BW, (h1 - h0) * M);
    for (let k = 0; k < 6; k++) {
      if (rnd() < 0.12) rect(x0 + k * BW / 6 + 2, h0 + 0.3, BW / 6 - 4, h1 - 0.5, 'rgba(240,214,160,0.4)');   // lit office
      rect(x0 + k * BW / 6 - 1, h0, 2.5, h1, '#1b2129');                                                      // mullion
    }
    rect(x0, h0 + (h1 - h0) * 0.32, BW, h0 + (h1 - h0) * 0.32 + 0.05, '#1b2129');                            // transom
  };
  for (let i = 0; i < PIT.BAYS; i++) {
    const x0 = (PIT.BAYS - 1 - i) * BW, team = i < 30 ? '#' + new THREE.Color(PIT.teams[Math.floor(i / 3)]).getHexString() : null;
    const pil = 0.75 * BW / PIT.BAY, dx = x0 + pil, dw = BW - 2 * pil;
    rect(x0, 0, BW, 4.3, '#c9c5bd');                                               // blockwork pillars
    for (let h = 0.2; h < 4.3; h += 0.2) rect(x0, h, BW, h + 0.014, '#aaa59c');
    if (team) {                                                                    // open door onto a lit garage
      rect(dx, 0, dw, 4.3, '#55595f');
      rect(dx + 3, 0.55, dw - 6, 3.1, team);                                       // team panels on the back wall
      rect(dx + 3, 0.55, dw - 6, 3.1, 'rgba(0,0,0,0.42)');
      rect(dx, 3.5, dw, 3.68, '#fff7e4');                                           // strip lights
      rect(dx, 0, dw, 0.5, '#c3c6ca');                                              // epoxy floor
      rect(dx, 0, 3, 4.3, 'rgba(0,0,0,0.35)'); rect(dx + dw - 3, 0, 3, 4.3, 'rgba(0,0,0,0.35)');
    } else {                                                                       // shutter down
      rect(dx, 0, dw, 4.3, '#aab0b6');
      for (let h = 0.1; h < 4.3; h += 0.12) rect(dx, h, dw, h + 0.025, '#8e949b');
    }
    rect(x0, 4.3, BW, 4.8, '#2a2e35');                                             // steel lintel
    if (team) rect(x0, 4.47, BW, 4.63, team);
    rect(x0, 4.8, BW, 5.3, '#3b4048');                                             // first-floor slab
    glazing(x0, 5.3, 8.3);
    rect(x0, 8.3, BW, 8.8, '#3b4048');                                             // second-floor slab
    glazing(x0, 8.8, 12.1);
    rect(x0, 12.1, BW, 12.8, '#d5d8db');                                           // parapet
  }
  const map = new THREE.CanvasTexture(cc);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return map;
}

{
  const P = PIT, group = new THREE.Group(), C = hex => new THREE.Color(hex), WHITE = C(0xffffff);
  const all = c => ({ f: c, b: c, t: c, u: c, s: c, e: c });
  const at = (a, l) => { const f = frameAt(a); return new THREE.Vector3(f.p.x + f.x.x * l, f.p.y, f.p.z + f.x.z * l); };
  const mid = a => (P.left(a) + P.right(a)) / 2, mid2 = a => (P.left2(a) + P.right2(a)) / 2;

  // pit exit inside La Source: a smooth line from the end of the pit lane (a = 333) to the run beside the track (456)
  const start = at(333, mid(333)), end = at(456, mid2(456));
  const ctrl = [at(329, mid(329)), start, ...P.hairpin.map(([x, z]) => new THREE.Vector3(x, 0, z)), end, at(460, mid2(460))]
    .map(v => new THREE.Vector3(v.x, 0, v.z));
  const line = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal'), K = ctrl.length - 1;
  const hw0 = (P.left(333) - P.right(333)) / 2, hw1 = (P.left2(456) - P.right2(456)) / 2;
  const hairpin = [];
  for (let k = 0, len = 0; k <= 140; k++) {
    const p = line.getPoint((1 + (K - 2) * k / 140) / K);
    if (k) len += p.distanceTo(hairpin[k - 1].p);
    hairpin.push({ p, len });
  }
  const total = hairpin[140].len;
  hairpin.forEach((st, k) => {
    const t = st.len / total, ahead = hairpin[Math.min(k + 1, 140)].p, behind = hairpin[Math.max(k - 1, 0)].p;
    st.x = new THREE.Vector3().crossVectors(UP, ahead.clone().sub(behind)).normalize();
    st.p.y = lerp(start.y, end.y, t);
    st.hw = lerp(hw0, hw1, t);
  });
  P.hairpinPts = hairpin.map(st => st.p);
  // the ground the complex levels (see pitPad), and the middle of the paddock
  const box = [Infinity, -Infinity, Infinity, -Infinity];
  const grow = (x, z, r = 0) => {
    box[0] = Math.min(box[0], x - r); box[1] = Math.max(box[1], x + r); box[2] = Math.min(box[2], z - r); box[3] = Math.max(box[3], z + r);
  };
  for (let a = -254; a <= 367; a += 4) { const f = frameAt(a); for (const l of [-98, 16]) grow(f.p.x + f.x.x * l, f.p.z + f.x.z * l); }
  for (const p of P.hairpinPts) grow(p.x, p.z, 30);
  P.padBox = box;
  P.centre = frameAt(200).p;

  const asphalt = quadSink(0.2), paint = quadSink(), conc = quadSink(), steel = quadSink(), glass = quadSink(),
        body = quadSink(), doors = quadSink(), glazed = quadSink(), stands = quadSink(), screens = quadSink();
  const cWhite = C(0xeeeeea), cConc = C(0xa9a7a2), cTop = C(0xbab8b2), cDeck = C(0x6e6862), cKerb = C(0xbdbbb5);
  const cSteel = C(0x5c636b), cGraph = C(0x24272c), cSeat = C(0x0e0f11), cRed = C(0xc8102e), cYellow = C(0xf2c200);
  const plainWall = [cConc, cTop, cConc], pitSide = [cConc, cTop, cWhite];       // right, top, left face colours
  const wall = (lc, h) => [[lc - 0.25, -1.5], [lc - 0.25, h], [lc + 0.25, h], [lc + 0.25, -1.5]];
  const slab = (r, l) => [[r, -1.2], [r, 0.005], [l, 0.005], [l, -1.2]];         // pavement with skirts

  // pavement: entry and pit lane, the exit inside La Source and beside the track, and the paddock road behind the
  // building, which stops 29 m short of the run down from La Source (lower than the paddock at this end), on a
  // retaining edge
  sweep(asphalt, trackStations(-207, 333, 1), st => slab(P.right(st.a), P.left(st.a)), WHITE);
  sweep(asphalt, hairpin, st => slab(-st.hw, st.hw), WHITE);
  sweep(asphalt, trackStations(456, 660.3, 1), st => slab(P.right2(st.a), P.left2(st.a)), WHITE);
  const apron = a => a < P.A0 + 7 * P.BAY ? -47 : a <= P.A1 ? -49 : a <= 278.4 ? P.garage : P.exitOuter(a) - 0.25;
  const paddock = trackStations(P.A0, 300, 1).map(st => {
    let lo = -72;
    while (lo < -49 && legCoords(st.p.x + st.x.x * lo, st.p.z + st.x.z * lo, 400, 700).d < 29) lo += 0.5;
    return { ...st, lo };
  });
  sweep(asphalt, paddock, st => slab(st.lo, apron(st.a)), WHITE);
  sweep(conc, paddock, st => [[st.lo - 0.3, -4], [st.lo - 0.3, 0.15], [st.lo, 0.15], [st.lo, -4]], plainWall, true);

  // walls: the entry's inner wall becoming the pit wall and running on to La Source, where its apex wall takes over
  sweep(conc, trackStations(-181, 372.7, 1), st => wall(P.inner(st.a), 1.3), pitSide, true);
  const apexLine = new THREE.CatmullRomCurve3([at(372.7, P.inner(372.7)), ...P.apex.map(([x, z]) => new THREE.Vector3(x, 0, z))]
    .map(v => new THREE.Vector3(v.x, 0, v.z)), false, 'centripetal');
  const apex = apexLine.getSpacedPoints(90).map((p, k, arr) => ({
    p: new THREE.Vector3(p.x, nearestTrack(p.x, p.z, true).y, p.z),
    x: new THREE.Vector3().crossVectors(UP, arr[Math.min(k + 1, 90)].clone().sub(arr[Math.max(k - 1, 0)])).normalize()
  }));
  sweep(conc, apex, () => wall(0, 1.3), pitSide, true);
  sweep(conc, trackStations(-188, -38, 1), st => wall(P.outer(st.a), 1.1), plainWall, true);       // entry's outer wall
  sweep(conc, trackStations(325.7, 333, 0.5), st => wall(P.kerb(st.a) + 0.25, 1.1), plainWall, true);
  sweep(conc, trackStations(278.4, 333, 1), st => wall(P.exitOuter(st.a), 1.1), plainWall, true);
  sweep(conc, hairpin, st => wall(st.hw + 0.25, 1.1), plainWall);
  sweep(conc, hairpin, st => wall(-st.hw - 0.25, 1.1), plainWall);
  sweep(conc, trackStations(456.4, 660.3, 1), st => wall(P.mergeOuter(st.a), 1.1), plainWall, true);
  // impact cushion on the nose of the entry's inner wall, on the side of the cars peeling off the track
  sweep(stands, trackStations(-184, -181, 0.5), st => { const L = P.left(st.a); return [[L, -0.3], [L, 1], [L + 1, 1], [L + 1, -0.3]]; },
    cYellow, true);

  // the team platform behind the pit wall, its glazed debris panels, posts and top rail
  sweep(conc, trackStations(-26, 325.7, 1), st => {
    const k = P.kerb(st.a), w = P.inner(st.a) - 0.25;
    return [[k, -0.05], [k, 0.2], [w, 0.2], [w, -0.05]];
  }, [cKerb, cDeck, cDeck], true);
  sweep(glass, trackStations(-20, 325.7, 2), st => [[P.inner(st.a) - 0.1, 1.3], [P.inner(st.a) - 0.1, 3.7]], WHITE);
  sweep(steel, trackStations(-20, 325.7, 2), st => {
    const lc = P.inner(st.a);
    return [[lc - 0.2, 3.7], [lc - 0.2, 3.8], [lc - 0.02, 3.8], [lc - 0.02, 3.7], [lc - 0.2, 3.7]];
  }, cSteel);
  for (let a = -18; a <= 325; a += 3) {
    const lc = P.inner(a), y = frameAt(a).p.y;
    trackBox(steel, a - 0.06, a + 0.06, lc - 0.2, lc - 0.04, y + 1.3, y + 3.8, all(cSteel));
  }

  // markings: fast-lane line, red divider, the pit-lane speed limit lines, each team's pit box, the pit exit line
  const stripe = (a0, a1, edge, w, c) => sweep(paint, trackStations(a0, a1, 2), st => [[edge(st.a) - w, 0.016], [edge(st.a), 0.016]], c);
  const across = (a, w, r, l, c) => sweep(paint, trackStations(a, a + w, w), () => [[r, 0.016], [l, 0.016]], c);
  stripe(-15, 300, a => P.kerb(a) - 0.6, 0.12, cWhite);
  const divider = a => P.kerb(a) - 6.3;
  stripe(-20, 278, divider, 0.12, cWhite);
  stripe(-20, 278, a => divider(a) - 0.12, 0.96, cRed);
  stripe(-20, 278, a => divider(a) - 1.08, 0.12, cWhite);
  for (const a of [-60, 305]) sweep(paint, trackStations(a - 0.15, a + 0.15, 0.3), st => [[P.right(st.a) + 0.05, 0.016], [P.left(st.a) - 0.05, 0.016]], cWhite);
  P.teams.forEach((_, k) => {
    const ac = P.teamAt(k), lc = (divider(ac) - 1.2 + P.garage) / 2;              // middle of the working lane
    for (const l of [lc - 1.45, lc + 1.55]) stripe(ac - 2.9, ac + 2.9, () => l, 0.1, cYellow);
    for (const a of [ac - 2.9, ac + 2.8]) across(a, 0.1, lc - 1.55, lc + 1.55, cYellow);
  });
  stripe(456, 548.3, a => P.left2(a), 0.2, cWhite);

  // pit building: each garage level at its own floor, stepping up the climb. The paddock side has the garages' rear
  // shutters (down) under the same glazed floors.
  const cRoof = C(0xe8eae9), cClad = C(0xc9cdd1), cSoffit = C(0x585d64), cTower = C(0x9ba2a9);
  const H0 = 4.8, H1 = 12.8;                                     // first floor and parapet top above each garage floor
  for (let i = 0; i < P.BAYS; i++) {
    const a0 = P.A0 + i * P.BAY, a1 = a0 + P.BAY, f0 = frameAt(a0), f1 = frameAt(a1), y = frameAt(a0 + P.BAY / 2).p.y;
    const back = i < 7 ? -47 : -49, front = i >= 11 && i <= 20 ? -22.7 : -25.6;
    const u0 = 1 - i / P.BAYS, u1 = 1 - (i + 1) / P.BAYS, r0 = (5 - i % 6) / P.BAYS, r1 = r0 + 1 / P.BAYS;
    const lo = [-2.5 / H1, H0 / H1], hi = [H0 / H1, 1];
    trackBox(doors, a0, a1, back, P.garage, y - 2.5, y + H0, { f: WHITE, b: WHITE }, { f: [u0, u1, ...lo], b: [r0, r1, ...lo] }, f0, f1);
    trackBox(body, a0, a1, back, P.garage, y - 2.5, y + H0, { s: cClad, e: cClad }, {}, f0, f1);
    trackBox(glazed, a0, a1, back, front, y + H0, y + H1, { f: WHITE, b: WHITE }, { f: [u0, u1, ...hi], b: [r0, r1, ...hi] }, f0, f1);
    trackBox(body, a0, a1, back, front, y + H0, y + H1, { t: cRoof, u: cSoffit, s: cClad, e: cClad }, {}, f0, f1);
  }
  const yEnd = frameAt(280).p.y;                                 // lower block at the La Source end
  trackBox(body, P.A1, 288, -47.5, -38.2, yEnd - 2.5, yEnd + 10.4, { f: cClad, b: cClad, t: cRoof, s: cClad, e: cClad });
  for (const [t0, t1] of [[73.2, 77.7], [122.3, 126.2], [206.7, 211.1], [249.8, 253.6]]) {   // stair towers
    const y = frameAt((t0 + t1) / 2).p.y;
    trackBox(body, t0, t1, -54.65, -48.9, y - 2.5, y + H1 + 2.6, { f: cTower, b: cTower, t: cRoof, s: cTower, e: cTower });
  }

  // team stands on the platform: raised deck, desk and monitors over the wall, stools, roof in team colours
  P.teams.forEach((hex, k) => {
    const tc = C(hex), ac = P.teamAt(k), y = frameAt(ac).p.y, kb = P.kerb(ac), wb = P.inner(ac) - 0.25;
    const part = (d0, d1, l0, l1, h0, h1, faces, sink = stands) => trackBox(sink, ac + d0, ac + d1, l0, l1, y + h0, y + h1, faces);
    part(-5, 5, kb - 0.1, wb, -0.3, 0.75, all(cGraph));
    part(-5, 5, wb - 0.6, wb + 0.05, 1.42, 1.5, all(cGraph));
    for (let j = 0; j < 8; j++) {
      const d = -4.025 + j * 1.15;
      part(d - 0.31, d + 0.31, wb - 0.13, wb - 0.07, 1.55, 1.95, { f: cGraph, t: cGraph, u: cGraph, s: cGraph, e: cGraph });
      part(d - 0.31, d + 0.31, wb - 0.13, wb - 0.07, 1.55, 1.95, { b: cGraph }, screens);   // the display faces the stools
      part(d - 0.22, d + 0.22, wb - 1.5, wb - 1.05, 0.75, 1.45, all(cSeat));
    }
    part(-5.2, 5.2, kb - 1.6, wb + 0.4, 3.8, 4.0, { f: cGraph, b: tc, t: tc, u: cGraph, s: tc, e: tc });
    for (const d of [-5, 4.92]) part(d, d + 0.08, kb - 0.1, wb, 0.75, 3.8, all(tc));
    part(-5, 5, kb - 0.16, kb - 0.08, 2.6, 3.8, all(tc));
    for (const d of [-4.95, 0, 4.95]) part(d - 0.05, d + 0.05, kb - 0.24, kb - 0.16, 0.75, 3.8, all(cSteel), steel);
  });

  // pit exit lights at the end of the platform, facing the cars leaving
  const lightA = 318, lightL = P.kerb(lightA) + 0.45, fl = frameAt(lightA);
  trackBox(steel, lightA - 0.06, lightA + 0.06, lightL - 0.06, lightL + 0.06, fl.p.y + 0.2, fl.p.y + 3.5, all(cSteel));
  trackBox(stands, lightA - 0.2, lightA - 0.06, lightL - 0.17, lightL + 0.17, fl.p.y + 2.75, fl.p.y + 3.45, all(cGraph));
  for (const [h, hex, lit] of [[3.25, 0xff2020, 0], [2.95, 0x20ff60, 2.5]]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0x111111, emissive: hex, emissiveIntensity: lit }));
    lamp.position.copy(fl.p).addScaledVector(fl.x, lightL).addScaledVector(fl.t, -0.21);
    lamp.position.y = fl.p.y + h;
    group.add(lamp);
  }

  const pitAsphalt = (() => {
    const S = 256, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d'), im = g.createImageData(S, S);
    for (let i = 0; i < S * S * 4; i += 4) {
      const v = Math.max(0, Math.min(255, 72 + (Math.random() - 0.5) * 30 + (Math.random() < 0.02 ? 34 : 0)));
      im.data[i] = im.data[i + 1] = v; im.data[i + 2] = v + 3; im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, metalness: 0.05 });
  })();
  // materials stick to feature sets the scene already compiles (the glass is unlit and so cheap to compile), so the
  // pits add no long shader compile to the first frame
  const vc = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  const facadeMap = pitFacadeTexture();
  group.add(
    asphalt.mesh(pitAsphalt, false),
    paint.mesh(vc({ roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), false),
    conc.mesh(vc({ roughness: 0.85 })),
    steel.mesh(vc({ metalness: 0.6, roughness: 0.45 })),
    glass.mesh(new THREE.MeshBasicMaterial({ color: 0xcfe0e8, transparent: true, opacity: 0.12, depthWrite: false,
      side: THREE.DoubleSide }), false),
    body.mesh(vc({ roughness: 0.6, metalness: 0.15 })),
    doors.mesh(new THREE.MeshStandardMaterial({ map: facadeMap, roughness: 0.75, metalness: 0.1 })),
    glazed.mesh(new THREE.MeshStandardMaterial({ map: facadeMap, roughness: 0.22, metalness: 0.45 })),
    stands.mesh(vc({ roughness: 0.5, metalness: 0.2 })),
    screens.mesh(new THREE.MeshStandardMaterial({ color: 0x0c1218, emissive: 0x4a7fb0, emissiveIntensity: 0.6, roughness: 0.3 }), false)
  );
  scene.add(group);
}

// The pit complex stands on levelled ground, 0.45 m under its pavement: { w, y } pulls the terrain towards y with
// weight w (null: untouched); n is nearestTrack(x, z). Three zones, each laid over the last:
//  - the pit side of the straight out to 75 m from the centreline, blending back over 20 m, but held 21-27 m clear
//    of the run down from La Source, which passes behind the paddock and is lower at the La Source end
//  - the pit exit's run beside that track, out to 21 m from its centreline, blending over 6 m
//  - the pit exit inside La Source: 6 m either side of its line, blending over 12 m, clear of the track itself
function pitPad(x, z, n) {
  const B = PIT.padBox;
  if (x < B[0] || x > B[1] || z < B[2] || z > B[3]) return null;
  const S = legCoords(x, z, -260, 372), E = legCoords(x, z, 400, 700);
  const box = (c, a0, a1, l0, l1) => Math.max(a0 - c.a, c.a - a1, l0 - c.l, c.l - l1, 0);
  let w = (1 - smoothstep(0, 20, box(S, -232, 333, -75, -6.5))) * smoothstep(21, 27, E.d), y = S.y - 0.45;
  const over = (wk, yk) => {
    if (wk <= 0) return;
    const W = w + wk - w * wk;
    y = (y * w * (1 - wk) + yk * wk) / W; w = W;
  };
  over(1 - smoothstep(0, 6, box(E, 446, 662, -21, -6.5)), E.y - 0.45);
  const H = PIT.hairpinPts;
  let dH = Infinity, k = 0;
  for (let j = 0; j < H.length; j++) { const d = (H[j].x - x) ** 2 + (H[j].z - z) ** 2; if (d < dH) { dH = d; k = j; } }
  let wH = (1 - smoothstep(6, 18, Math.sqrt(dH))) * smoothstep(10.5, 14, n.d);
  if (k === 0 || k === H.length - 1) {                    // nothing beyond either end: the other zones take over
    const p = H[k], q = H[k ? k - 1 : 1], ax = p.x - q.x, az = p.z - q.z;
    wH *= 1 - smoothstep(0, 4, ((x - p.x) * ax + (z - p.z) * az) / Math.hypot(ax, az));
  }
  over(wH, H[k].y - 0.45);
  return w > 1e-3 ? { w, y } : null;
}

// Where the forest must not grow: the levelled pit complex, and the paddock in the V between the pit straight and
// the run down from La Source
function pitClear(x, z, n) {
  const pad = pitPad(x, z, n);
  if (pad && pad.w > 0.02) return true;
  if ((x - PIT.centre.x) ** 2 + (z - PIT.centre.z) ** 2 > 450 * 450) return false;
  const S = legCoords(x, z, -260, 372), E = legCoords(x, z, 400, 700);
  return S.a > -30 && S.a < 380 && S.l < 0 && E.l < 0 && E.a < 720;
}

/* =====================================================================
   4. TERRAIN (Ardennes hills following Spa's real 105 m elevation range)
   ===================================================================== */
const TRACK_R = Math.max(...samples.map(s => Math.hypot(s.p.x, s.p.z)));

// Coarse anchors along the 7 km lap so surrounding Ardennes hills naturally match the track's altitude
// (high ~105 m ridge at Les Combes/Malmedy, low ~0 m valley at Stavelot, rising hillside at Raidillon)
const elevAnchors = [];
for (let i = 0; i < N; i += Math.floor(N / 70)) {
  const p = samples[i].p;
  elevAnchors.push([p.x, p.y, p.z]);
}
function baseArdennesY(x, z) {
  let num = 0, den = 0;
  for (let k = 0; k < elevAnchors.length; k++) {
    const a = elevAnchors[k], dx = x - a[0], dz = z - a[2];
    const w = 1 / (dx * dx + dz * dz + 65000);
    num += w * a[1];
    den += w;
  }
  return num / den;
}

function naturalHeight(x, z) {
  let h = baseArdennesY(x, z)
        + 14 * Math.sin(x * 0.0045 + 0.5) * Math.cos(z * 0.005)
        + 7 * Math.sin(x * 0.014 + 2.0) * Math.sin(z * 0.012 + 1.0)
        + 2.4 * Math.sin(x * 0.045) * Math.cos(z * 0.04);
  const r = Math.hypot(x, z);
  h += Math.max(0, r - TRACK_R - 90) * 0.16;   // taller forested ridges framing the valley
  return h;
}

const FLAT = TRACK_HALF_W + 9, BLEND = 52;
// info, if given, gets info.d, the distance to the centreline (Infinity far out), and info.pad, whether the pit
// complex levels this spot
function groundHeight(x, z, info = null) {
  if (info) { info.pad = false; info.d = Infinity; }
  const nat = naturalHeight(x, z);
  if (Math.hypot(x, z) > TRACK_R + 90) return nat;
  const n = nearestTrack(x, z);
  if (info) info.d = n.d;
  const h = n.d >= FLAT + BLEND ? nat : lerp(n.y - 0.35, nat, smoothstep(FLAT, FLAT + BLEND, n.d));
  const pad = pitPad(x, z, n);   // the pit complex stands on levelled ground
  if (!pad) return h;
  if (info) info.pad = true;
  return lerp(h, pad.y, pad.w);
}

// A 7.4 m grid, with a 1.5 m patch wherever the pit complex levels the ground, so the ground follows its pavement
// edges instead of cutting through them. The patch's border follows the coarse grid's edges, so no cracks open.
function createTerrain() {
  const SIZE = 3400, SEG = 460, CELL = SIZE / SEG, F = 5, R = SEG + 1;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3), padded = new Uint8Array(pos.count), info = {};
  const cA = new THREE.Color(0x3f6e2a), cB = new THREE.Color(0x6a8f37), cMown = new THREE.Color(0x5c9a3a),
        cRock = new THREE.Color(0x6d6450), c = new THREE.Color();
  const tint = (x, z, y, d) => {   // d: distance to the centreline
    const noise = 0.5 + 0.5 * Math.sin(x * 0.035 + Math.cos(z * 0.03) * 2.0) * Math.cos(z * 0.025);
    c.copy(cA).lerp(cB, noise);
    if (d < FLAT + 12) c.lerp(cMown, 1 - smoothstep(FLAT - 2, FLAT + 10, d));
    return c.lerp(cRock, smoothstep(95, 175, y) * 0.55);
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const y = groundHeight(x, z, info);
    pos.setY(i, y);
    padded[i] = info.pad ? 1 : 0;
    tint(x, z, y, info.d);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  // cells (ix, iy) touching levelled ground leave the coarse grid for the fine patch
  const fine = new Uint8Array(SEG * SEG);
  const isFine = (ix, iy) => ix >= 0 && iy >= 0 && ix < SEG && iy < SEG && fine[ix + SEG * iy] === 1;
  for (let iy = 0; iy < SEG; iy++) {
    for (let ix = 0; ix < SEG; ix++) {
      const v = ix + R * iy;
      fine[ix + SEG * iy] = padded[v] | padded[v + 1] | padded[v + R] | padded[v + R + 1];
    }
  }
  const coarse = geo.index.array, keep = [];
  for (let k = 0; k < SEG * SEG; k++) if (!fine[k]) for (let j = 6 * k; j < 6 * k + 6; j++) keep.push(coarse[j]);
  geo.setIndex(keep);

  // fine vertices on global fine-grid coordinates (gx, gy); on a border with the coarse grid they lie on its edge
  const fpos = [], fcol = [], fuv = [], fidx = [], seen = new Map(), Y = (ix, iy) => pos.getY(ix + R * iy);
  const vert = (gx, gy) => {
    const key = gx * (SEG * F + 1) + gy;
    let i = seen.get(key);
    if (i !== undefined) return i;
    const x = gx * CELL / F - SIZE / 2, z = gy * CELL / F - SIZE / 2, ex = gx % F === 0, ey = gy % F === 0;
    const cx = Math.floor(gx / F), cy = Math.floor(gy / F);
    let y = groundHeight(x, z, info);                    // also fills info.d for the colour
    if (ex && ey) y = Y(cx, cy);
    else if (ex && !(isFine(cx - 1, cy) && isFine(cx, cy))) y = lerp(Y(cx, cy), Y(cx, cy + 1), (gy % F) / F);
    else if (ey && !(isFine(cx, cy - 1) && isFine(cx, cy))) y = lerp(Y(cx, cy), Y(cx + 1, cy), (gx % F) / F);
    i = fpos.length / 3;
    fpos.push(x, y, z);
    tint(x, z, y, info.d);
    fcol.push(c.r, c.g, c.b);
    fuv.push(gx / (SEG * F), 1 - gy / (SEG * F));
    seen.set(key, i);
    return i;
  };
  for (let iy = 0; iy < SEG; iy++) {
    for (let ix = 0; ix < SEG; ix++) {
      if (!fine[ix + SEG * iy]) continue;
      for (let v = 0; v < F; v++) {
        for (let u = 0; u < F; u++) {
          const gx = ix * F + u, gy = iy * F + v;
          const a = vert(gx, gy), b = vert(gx, gy + 1), cc = vert(gx + 1, gy + 1), d = vert(gx + 1, gy);
          fidx.push(a, b, d, b, cc, d);
        }
      }
    }
  }
  const fgeo = new THREE.BufferGeometry();
  fgeo.setAttribute('position', new THREE.Float32BufferAttribute(fpos, 3));
  fgeo.setAttribute('color', new THREE.Float32BufferAttribute(fcol, 3));
  fgeo.setAttribute('uv', new THREE.Float32BufferAttribute(fuv, 2));
  fgeo.setIndex(fidx);
  fgeo.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, map: grassTexture(SIZE / 4) });
  const group = new THREE.Group();
  for (const g of [geo, fgeo]) {
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
scene.add(createTerrain());

/* =====================================================================
   5. GRANDSTANDS + TRACKSIDE BOARDS
   ===================================================================== */
function createGrandstand(rows = 9, width = 42) {
  const g = new THREE.Group();
  const concrete = new THREE.MeshStandardMaterial({ color: 0xb9b3a8, roughness: 0.9 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x5b6470, metalness: 0.7, roughness: 0.4 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xe8e4dc, metalness: 0.3, roughness: 0.5, side: THREE.DoubleSide });
  const RISE = 0.6, DEPTH = 1.2;
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true; g.add(m); return m;
  };
  // stepped tiers (seats go up toward -z, facing +z)
  for (let r = 0; r < rows; r++) {
    const h = (r + 1) * RISE;
    add(new THREE.BoxGeometry(width, h, DEPTH), concrete, 0, h / 2, -r * DEPTH);
  }
  // foundation hiding uneven ground
  add(new THREE.BoxGeometry(width + 1, 14, rows * DEPTH + 1), concrete, 0, -7, -(rows - 1) * DEPTH / 2);
  // back wall, pillars, roof
  const topY = rows * RISE;
  add(new THREE.BoxGeometry(width, 5, 0.3), concrete, 0, topY + 2.5, -rows * DEPTH + 0.4);
  for (let x = -width / 2 + 1; x <= width / 2 - 1; x += 8) {
    add(new THREE.BoxGeometry(0.3, 5.5, 0.3), steel, x, topY + 2.75, -rows * DEPTH + 0.8);
  }
  const roof = add(new THREE.BoxGeometry(width + 2, 0.25, rows * DEPTH + 4), roofMat, 0, topY + 5.6, -(rows * DEPTH) / 2 + 1.5);
  roof.rotation.x = -0.07;

  // crowd (instanced)
  const palette = [0xe63946, 0xf1faee, 0xffb703, 0x219ebc, 0x8ecae6, 0xfb8500, 0x2a9d8f, 0x222222, 0xd62828];
  const SEAT = 0.85, perRow = Math.floor(width / SEAT);
  const crowd = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.85, 0.35),
    new THREE.MeshStandardMaterial({ roughness: 0.8 }), rows * perRow);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  let k = 0;
  for (let r = 0; r < rows; r++) {
    for (let s = 0; s < perRow; s++) {
      if (rand() < 0.25) continue;
      m.makeTranslation(-width / 2 + 0.5 + s * SEAT + (rand() - 0.5) * 0.15, (r + 1) * RISE + 0.42, -r * DEPTH - 0.1);
      crowd.setMatrixAt(k, m);
      crowd.setColorAt(k, col.setHex(palette[Math.floor(rand() * palette.length)]));
      k++;
    }
  }
  crowd.count = k;
  crowd.castShadow = true;
  g.add(crowd);
  return g;
}

function boardTexture(text, bg, fg, w = 1024) {
  const c = document.createElement('canvas'); c.width = w; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, 128);
  g.fillStyle = fg; g.font = '800 82px "Barlow Condensed", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

// Index of the Eau Rouge valley dip (local elevation minimum between La Source and Raidillon, ~1040 m from Start)
const idxAtDist = d => Math.round((((d % TRACK_LEN) + TRACK_LEN) % TRACK_LEN) / (TRACK_LEN / N)) % N;
let iDip = idxAtDist(800);
for (let i = idxAtDist(800); i <= idxAtDist(1250); i++) {
  if (samples[i].p.y < samples[iDip].p.y) iDip = i;
}

function placeBeside(index, offset, rows, width, preferSign = 1) {
  // choose a side whose entire grandstand footprint clears the track & guardrails
  const s = samples[((index % N) + N) % N];
  const minClear = TRACK_HALF_W + 10;
  for (const sign of [preferSign, -preferSign]) {
    const p = s.p.clone().addScaledVector(s.x, sign * offset);
    const fx = -sign * s.x.x, fz = -sign * s.x.z;
    const rx = fz, rz = -fx;
    let ok = true;
    for (let u = -1; u <= 1 && ok; u += 0.5) {
      for (const lz of [2, -rows * 1.2 - 1]) {
        const lx = u * (width / 2 + 1.5);
        if (nearestTrack(p.x + rx * lx + fx * lz, p.z + rz * lx + fz * lz, true).d < minClear) ok = false;
      }
    }
    if (ok) return { p, s, sign };
  }
  return { p: s.p.clone().addScaledVector(s.x, preferSign * offset), s, sign: preferSign };
}

function addGrandstand(index, offset, rows, width, preferSign = 1) {
  const { p, s } = placeBeside(index, offset, rows, width, preferSign);
  const gs = createGrandstand(rows, width);
  gs.position.set(p.x, 0, p.z);
  gs.lookAt(s.p.x, 0, s.p.z);
  gs.updateMatrixWorld();
  // rest on the highest ground under the footprint
  let y = s.p.y - 0.35;
  for (const [lx, lz] of [[-width / 2, 0], [width / 2, 0], [-width / 2, -rows * 1.2], [width / 2, -rows * 1.2]]) {
    const w = gs.localToWorld(new THREE.Vector3(lx, 0, lz));
    y = Math.max(y, groundHeight(w.x, w.z));
  }
  gs.position.y = y;
  scene.add(gs);
  return gs.position.clone();
}
const standSpots = [
  addGrandstand(iDip + 80, 28, 10, 48, 1),          // Gold 3 overlooking Eau Rouge / Raidillon
  addGrandstand(iDip + 170, 28, 9, 42, 1),          // upper Raidillon climb
  addGrandstand(GRID_I, 28, 10, 56, 1),             // Start/Finish main grandstand
  addGrandstand(idxAtDist(395), 26, 8, 36, 1),      // La Source (T1) hairpin
  addGrandstand(idxAtDist(6750), 26, 8, 36, 1)      // Bus Stop chicane entry (outside T18)
];

// Trackside boards along the Eau Rouge -> Raidillon climb
{
  const boardMats = [
    new THREE.MeshStandardMaterial({ map: boardTexture('SPA-FRANCORCHAMPS', '#13233f', '#ffffff'), roughness: 0.6 }),
    new THREE.MeshStandardMaterial({ map: boardTexture('EAU ROUGE · RAIDILLON', '#f2efe6', '#b5121b'), roughness: 0.6 }),
    new THREE.MeshStandardMaterial({ map: boardTexture('ENDURANCE · OPEN WHEEL', '#f2c200', '#1b120a'), roughness: 0.6 })
  ];
  const geo = new THREE.PlaneGeometry(9, 1.1);
  for (let k = 0; k < 12; k++) {
    const idx = (iDip - 40 + k * 28 + N) % N;
    const s = samples[idx];
    for (const side of [-1, 1]) {
      const p = s.p.clone().addScaledVector(s.x, side * (railOff(side, idx) - 0.3));
      const b = new THREE.Mesh(geo, boardMats[(k + (side > 0 ? 1 : 0)) % boardMats.length]);
      b.position.set(p.x, s.p.y + 0.25, p.z);
      b.lookAt(s.p.x, s.p.y + 0.25, s.p.z);
      b.castShadow = true;
      scene.add(b);
    }
  }
}

/* =====================================================================
   6. PINE FOREST (instanced cones + cylinders across the Ardennes)
   ===================================================================== */
function createForest(count = 7500) {
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.4, 2.4, 6).translate(0, 1.2, 0);
  const lowGeo = new THREE.ConeGeometry(2.4, 5.2, 12).translate(0, 4.4, 0);
  const highGeo = new THREE.ConeGeometry(1.65, 4.2, 12).translate(0, 7.4, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const lows = new THREE.InstancedMesh(lowGeo, leafMat, count);
  const highs = new THREE.InstancedMesh(highGeo, leafMat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  const col = new THREE.Color(), base = new THREE.Color(0x1d4a2a), alt = new THREE.Color(0x2f5e2c);
  let placed = 0, tries = 0;
  while (placed < count && tries < count * 8) {
    tries++;
    const ang = rand() * Math.PI * 2, rad = 25 + Math.sqrt(rand()) * 1450;
    const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
    // patchy Ardennes forest density
    const dens = 0.5 + 0.5 * Math.sin(x * 0.011 + 1.3) * Math.cos(z * 0.013 - 0.4);
    if (rand() > dens + 0.25) continue;
    if (Math.hypot(x, z) < TRACK_R + 90) {
      const n = nearestTrack(x, z);
      if (n.d < TRACK_HALF_W + 14 || pitClear(x, z, n)) continue;
    }
    if (standSpots.some(s => Math.hypot(s.x - x, s.z - z) < 38)) continue;
    const s = 0.75 + rand() * 0.95;
    pos.set(x, groundHeight(x, z) - 0.2, z);
    q.setFromAxisAngle(UP, rand() * Math.PI * 2);
    sc.set(s, s * (0.85 + rand() * 0.4), s);
    m.compose(pos, q, sc);
    trunks.setMatrixAt(placed, m); lows.setMatrixAt(placed, m); highs.setMatrixAt(placed, m);
    col.copy(base).lerp(alt, rand());
    lows.setColorAt(placed, col); highs.setColorAt(placed, col.multiplyScalar(1.08));
    placed++;
  }
  const g = new THREE.Group();
  for (const im of [trunks, lows, highs]) {
    im.count = placed; im.castShadow = true; im.receiveShadow = true; g.add(im);
  }
  return g;
}
scene.add(createForest());

/* =====================================================================
   7. PROCEDURAL CAR MODELS  (forward = +Z, ground at y = 0)
   ===================================================================== */
const MAT = {
  carbon: new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.42, metalness: 0.35 }),
  tire:   new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.88 }),
  rim:    new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.9, roughness: 0.28 }),
  spoke:  new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.95, roughness: 0.22 }),
  glass:  new THREE.MeshPhysicalMaterial({ color: 0x0c1218, metalness: 0.3, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02 }),
  tail:   new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff1a1a, emissiveIntensity: 2.4 }),
  head:   new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1cc, emissiveIntensity: 2.2 }),
  rimDark:   new THREE.MeshStandardMaterial({ color: 0x141518, metalness: 0.7, roughness: 0.35 }),
  spokeDark: new THREE.MeshStandardMaterial({ color: 0x1c1d21, metalness: 0.75, roughness: 0.3 })
};

// Box whose back (−z) and front (+z) faces have different width/height; bottom sits at y = 0
function taperedBox(wBack, hBack, wFront, hFront, len) {
  const g = new THREE.BoxGeometry(1, 1, len);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const front = p.getZ(i) > 0;
    p.setX(i, p.getX(i) * (front ? wFront : wBack));
    p.setY(i, (p.getY(i) + 0.5) * (front ? hFront : hBack));
  }
  g.computeVertexNormals();
  return g;
}

function addPart(group, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  m.castShadow = true; m.receiveShadow = true;
  group.add(m);
  return m;
}

function strut(group, a, b, r, mat) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const m = addPart(group, new THREE.CylinderGeometry(r, r, dir.length(), 6), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, dir.normalize());
  return m;
}

// style: { rim, spoke, spokes, rimFrac } overrides the rim/spoke materials and the spoke-pair count
function createWheel(r, w, accentColor, style = {}) {
  const group = new THREE.Group();
  const spin = new THREE.Group();
  group.add(spin);
  const pairs = style.spokes ?? 5;
  addPart(spin, new THREE.CylinderGeometry(r, r, w, 48).rotateZ(Math.PI / 2), MAT.tire);
  const rf = style.rimFrac ?? 0.64;   // rim radius as a share of the tyre radius
  addPart(spin, new THREE.CylinderGeometry(r * rf, r * rf, w + 0.012, 36).rotateZ(Math.PI / 2), style.rim ?? MAT.rim);
  for (let k = 0; k < pairs; k++) {
    addPart(spin, new THREE.BoxGeometry(w + 0.024, 0.045 * 5 / pairs + 0.012, r * rf * 1.875), style.spoke ?? MAT.spoke, 0, 0, 0, k * Math.PI / pairs);
  }
  const ringMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.5 });
  addPart(spin, new THREE.CylinderGeometry(0.04, 0.04, w + 0.05, 6).rotateZ(Math.PI / 2), ringMat);   // centre-lock nut
  for (const sx of [-1, 1]) {
    addPart(spin, new THREE.TorusGeometry(r * 0.83, 0.013, 6, 48).rotateY(Math.PI / 2), ringMat, sx * (w / 2 + 0.002));
  }
  return { group, spin, r };
}

// Race number plate on both flanks (x = distance of the panel from the centreline)
function addNumber(car, n, x, y, z, w, h) {
  const mat = new THREE.MeshStandardMaterial({ map: boardTexture(String(n), '#f3f1ec', '#111111', 160), roughness: 0.5 });
  for (const sx of [-1, 1]) addPart(car, new THREE.PlaneGeometry(w, h), mat, sx * x, y, z, 0, sx * Math.PI / 2);
}

// Everything except the wheels moves into a "body" group so it can roll, pitch and heave on its suspension
function splitBody(car) {
  const ud = car.userData, body = new THREE.Group();
  body.add(...car.children.filter(c => !ud.wheels.some(w => w.group === c)));
  car.add(body);
  ud.body = body;
  ud.wheelbase = ud.wheels[0].group.position.z - ud.wheels[2].group.position.z;   // wheels are built front axle first
  return car;
}

// Physical paint whose colour, roughness, metalness and clearcoat come from a GLSL livery(col, rough, metal, coat)
// function of the body-space position vLp and normal vLn; the livery may also write lvEmit (emissive radiance) or
// discard. Uniforms: numbers become floats, THREE.Colors vec3s, textures sampler2Ds. `zone` adds the per-vertex
// vZone attribute.
function proceduralPaint(glsl, uniforms, { zone = false, side = THREE.FrontSide } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05, side });
  const decl = Object.entries(uniforms).map(([k, v]) => `uniform ${v.isTexture ? 'sampler2D' : v.isColor ? 'vec3' : 'float'} ${k};`).join('\n');
  const vary = `varying vec3 vLp;\nvarying vec3 vLn;\n${zone ? 'varying float vZone;' : ''}`;
  m.onBeforeCompile = sh => {
    for (const [k, v] of Object.entries(uniforms)) sh.uniforms[k] = { value: v };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${zone ? 'attribute float zone;' : ''}\n${vary}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLp = position; vLn = normal;${zone ? ' vZone = zone;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${decl}\n${vary}\nvec3 lvEmit;\n${glsl}`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );',
        'vec3 lvCol; float lvRough, lvMetal, lvCoat;\nlvEmit = vec3(0.0);\nlivery(lvCol, lvRough, lvMetal, lvCoat);\nvec4 diffuseColor = vec4( lvCol, opacity );')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = lvRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lvEmit;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = lvMetal;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= lvCoat;\n#endif');
  };
  m.customProgramCacheKey = () => glsl;
  return m;
}

// Skin through closed rings of Vector3 (equal point counts), faces pointing away from each ring's centre;
// the two end rings are capped flat unless caps is false.
function loftGeometry(rings, { caps = true } = {}) {
  const P = rings[0].length, pos = [], idx = [];
  const centre = r => r.reduce((c, v) => c.add(v), new THREE.Vector3()).divideScalar(r.length);
  for (const ring of rings) for (const v of ring) pos.push(v.x, v.y, v.z);
  // winding from a well-formed quad in the middle
  const m = Math.min(Math.floor(rings.length / 2), rings.length - 2), r0 = rings[m], r1 = rings[m + 1], c0 = centre(r0);
  let j0 = 0;
  r0.forEach((v, j) => { if (v.distanceTo(c0) > r0[j0].distanceTo(c0)) j0 = j; });
  const e1 = r0[(j0 + 1) % P].clone().sub(r0[j0]), e2 = r1[j0].clone().sub(r0[j0]);
  const flip = e1.cross(e2).dot(r0[j0].clone().sub(c0)) < 0;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < P; j++) {
      const a = i * P + j, b = i * P + (j + 1) % P, c = a + P, d = b + P;
      idx.push(...(flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c]));
    }
  }
  for (const [end, next] of caps ? [[rings[0], rings[1]], [rings[rings.length - 1], rings[rings.length - 2]]] : []) {
    const axis = centre(end).sub(centre(next)).normalize();
    const u = new THREE.Vector3().crossVectors(axis, Math.abs(axis.y) < 0.9 ? UP : new THREE.Vector3(1, 0, 0)).normalize();
    const v = new THREE.Vector3().crossVectors(axis, u);
    const base = pos.length / 3;
    for (const p of end) pos.push(p.x, p.y, p.z);
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(end.map(p => new THREE.Vector2(p.dot(u), p.dot(v))), [])) {
      const n = end[b].clone().sub(end[a]).cross(end[c].clone().sub(end[a]));
      idx.push(...(n.dot(axis) > 0 ? [a, b, c] : [a, c, b]).map(k => k + base));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Mirror a geometry to the other side of the car (x -> -x) keeping its faces outward
function mirrorX(geo) {
  const g = geo.clone().scale(-1, 1, 1), ix = g.index.array;
  for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
  g.computeVertexNormals();
  return g;
}

// Superellipse ring in the x-y plane at z: half-width w about xc, from bottom b to top t.
// taper narrows the top (1 = a point), under narrows the bottom; shapeY(x, y) can carve the result.
function superRing(z, { xc = 0, w, b, t, p = 2.5, taper = 0, under = 0, shapeY = null }, n = 48) {
  const ring = [], yc = (t + b) / 2, hh = (t - b) / 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const u = Math.sign(c) * Math.abs(c) ** (2 / p), v = Math.sign(s) * Math.abs(s) ** (2 / p);
    const x = xc + w * u * (1 - taper * (v + 1) / 2 - under * (1 - v) / 2);
    const y = yc + hh * v;
    ring.push(new THREE.Vector3(x, shapeY ? shapeY(x, y, v) : y, z));
  }
  return ring;
}

/* ---------- 7a. F1 Car (Mercedes-AMG F1 W10, 2019, built 1:1 to the FIA technical regulations) ---------- */
// Dimensions come from the FIA Formula One Technical Regulations of 30 April 2019 (the 2020 edition, which carried
// the 2019 bodywork rules over) and from calibrated side, front and rear photos of the W10:
//  - 3.698 m wheelbase, front / rear track 1.625 / 1.540 m, 2.000 m over the tyres; 1.16 deg static rake with the
//    reference plane (the underside of the floor) 30 mm above the road at the front axle and 105 mm at the rear
//  - 670 mm Pirelli tyres on 13" OZ rims; complete wheels 374 mm wide at the front and 459 mm at the rear
//  - front wing 2.0 m wide, its leading edge on the FIA outline (R500 at the centre, 1215 mm ahead of the front
//    axle, then 1225 mm less a fifth of the distance from the centre line); the centre 500 mm is the FIA's
//    own profile (Drawing 7, trailing edge 86.65 mm up), outboard a main plane and four flaps up to 300 mm high and
//    endplates 930 mm out; nose tip 1110 mm ahead of the axle on two pylons, the cape beneath it
//  - survival cell sections, cockpit opening (plane C-C 1810 mm behind the front axle), halo (front fixing 975 mm
//    ahead of C-C, 640 mm up) and roll hoop at 945 mm per Articles 15.2-15.5
//  - sidepods, engine cover and fin inside Articles 3.5.1-3.5.7 (the fin rides the 3.5.1c line); stepped floor with
//    the 300 mm plank; diffuser rising to 175 mm at 350 mm behind the rear axle
//  - rear wing between 150 and 500 mm behind the rear axle and 650-870 mm up, 1050 mm over the endplates, with the
//    DRS flap pivoting at its trailing edge (Art. 3.6.8): 12 mm slot closed, 79 mm open; crash structure, rain
//    light and tailpipe per Articles 3.6.5 and 5.8. Overall 5.70 m long
// Livery: silver into black through a dot field, teal swooshes, white and black race numbers; no sponsors or logos.
const F1_ZF = 1.849, F1_ZR = -1.849;          // front / rear wheel centre lines (3.698 m wheelbase)
const F1_RAKE = 1.16 * Math.PI / 180;         // static rake of the reference plane, nose down
const F1_HF = 0.030;                          // reference plane above the road at the front wheel centre line
const F1_TEAL = 0x00d2be;
const f1se = (t, p) => (t = Math.abs(t)) >= 1 ? 0 : Math.pow(1 - Math.pow(t, p), 1 / p);   // superellipse arc
const f1smax = (a, b, k) => { const q = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + q * q * k / 4; };

// FIA Drawing 7: the one front-wing profile allowed within 250 mm of the car centre line, in mm from its lower
// trailing-edge point (x forward-negative, z up): lower surface from the trailing edge to the leading edge, then upper
const F1_NEUTRAL = [
  [0, 0], [-2.398, -0.398], [-8.372, -1.368], [-16.149, -2.604], [-25.159, -3.987], [-35.076, -5.427],
  [-45.661, -6.852], [-56.726, -8.191], [-68.126, -9.375], [-79.732, -10.352], [-91.431, -11.073], [-103.126, -11.507],
  [-114.728, -11.650], [-126.161, -11.496], [-137.354, -11.056], [-148.236, -10.357], [-158.752, -9.425],
  [-168.842, -8.303], [-178.452, -7.017], [-187.530, -5.580], [-196.029, -4.008], [-203.897, -2.303],
  [-211.091, -0.476], [-217.563, 1.472], [-223.270, 3.527], [-228.183, 5.691], [-232.251, 7.948], [-235.436, 10.288],
  [-237.705, 12.704], [-239.021, 15.158], [-239.347, 17.719], [-238.936, 19.631], [-237.523, 21.906],
  [-235.173, 24.031], [-231.914, 25.960], [-227.784, 27.681], [-222.823, 29.190], [-217.070, 30.488],
  [-210.571, 31.569], [-203.361, 32.432], [-195.493, 33.077], [-187.006, 33.506], [-177.949, 33.719],
  [-168.375, 33.711], [-158.335, 33.474], [-147.886, 33.000], [-137.088, 32.257], [-126.006, 31.209],
  [-114.705, 29.846], [-103.258, 28.171], [-91.745, 26.187], [-80.239, 23.911], [-68.844, 21.386], [-57.651, 18.663],
  [-46.779, 15.817], [-36.359, 12.927], [-26.557, 10.093], [-17.578, 7.412], [-9.710, 5.013], [-3.418, 3.066],
  [0.137, 1.955]
];
// front-wing leading edge in plan (Art. 3.3): metres ahead of the front axle at |x|, R500 at the centre
const f1Periph = ax => ax < 0.098 ? 0.7151 + Math.sqrt(0.25 - ax * ax) : 1.225 - 0.2 * ax;

// Aerofoil section [u, v] in chord units, leading edge to trailing edge over the upper surface and back under:
// NACA four-digit thickness t, camber k bowing downward (an inverted, downforce section), maximum camber at 40 %
function f1Foil(t, k, n) {
  const h = n / 2, up = [], lo = [];
  for (let i = 0; i <= h; i++) {
    const u = (1 - Math.cos(i / h * Math.PI)) / 2;
    const yt = 5 * t * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4);
    const yc = -k * (u < 0.4 ? (0.8 * u - u * u) / 0.16 : (0.2 + 0.8 * u - u * u) / 0.36);
    up.push([u, yc + yt]); lo.push([u, yc - yt]);
  }
  return [...up, ...lo.slice(1, -1).reverse()];
}
// that section as a ring in the plane x = le.x (for lofting across the span): leading edge at le, chord c running
// rearward at incidence a (trailing edge up for a > 0)
function foilRing(le, c, a, t, k, n = 32) {
  const ca = Math.cos(a), sa = Math.sin(a);
  return f1Foil(t, k, n).map(([u, v]) => new THREE.Vector3(le.x, le.y + c * (u * sa + v * ca), le.z - c * (u * ca - v * sa)));
}
// lowest point of such a section below its leading edge
const f1FoilLow = (c, a, t, k) => Math.min(...f1Foil(t, k, 64).map(([u, v]) => c * (u * Math.sin(a) + v * Math.cos(a))));

// Paint for every painted part, in reference-plane coordinates (y up from the reference plane, z forward with the
// front axle at 1.849). uPart: 0 body, 1 front wing, 2 halo, 3 rear-wing main plane, 4 DRS flap (its own frame).
const F1_LIVERY_GLSL = /* glsl */`
  float lin(float x, float x0, float y0, float x1, float y1) { return mix(y0, y1, clamp((x - x0) / (x1 - x0), 0.0, 1.0)); }
  float fall(float a, float b, float x) { return 1.0 - smoothstep(a, b, x); }
  // centre heights of the teal swooshes on the nose and chassis (A) and on the sidepod (B), s metres behind the axle
  float swooshA(float s) {
    return s < -0.15 ? lin(s, -0.70, 0.27, -0.15, 0.385) : s < 0.2 ? lin(s, -0.15, 0.385, 0.2, 0.44)
         : s < 0.5 ? lin(s, 0.2, 0.44, 0.5, 0.458) : s < 0.85 ? lin(s, 0.5, 0.458, 0.85, 0.425)
         : s < 1.1 ? lin(s, 0.85, 0.425, 1.1, 0.385) : lin(s, 1.1, 0.385, 1.4, 0.33);
  }
  float swooshB(float s) {
    return s < 1.8 ? lin(s, 1.4, 0.305, 1.8, 0.27) : s < 2.3 ? lin(s, 1.8, 0.27, 2.3, 0.235) : lin(s, 2.3, 0.235, 2.8, 0.22);
  }
  void livery(out vec3 col, out float rough, out float metal, out float coat) {
    vec3 p = vLp, n = normalize(vLn);
    float s = 1.849 - p.z, ax = abs(p.x);
    float blk = 0.0, teal = 0.0, white = 0.0;
    if (uPart < 0.5) {
      // silver into black through a field of shrinking silver dots, running rearward and downward
      float a0 = mix(2.55, 2.12, clamp((p.y - 0.35) / 0.55, 0.0, 1.0));
      float c = smoothstep(a0, a0 + 0.75, s);
      vec2 uv = (abs(n.x) > 0.5 ? p.zy : p.zx) / 0.034;
      uv.x += 0.5 * mod(floor(uv.y), 2.0);
      float d = length(fract(uv) - 0.5), r = 0.72 * sqrt(1.0 - c), aa = fwidth(d) + 1e-4;
      blk = c >= 1.0 ? 1.0 : smoothstep(r - aa, r + aa, d);
      // teal swooshes, black below them
      float flank = smoothstep(0.2, 0.5, abs(n.x));
      float y0 = s < 1.4 ? swooshA(s) : swooshB(s);
      float h0 = s < 1.4 ? 0.017 * smoothstep(-0.72, -0.5, s) * fall(1.25, 1.42, s)
                         : 0.019 * smoothstep(1.38, 1.5, s) * fall(2.3, 2.8, s);
      if (s > -0.7 && s < 2.8) {
        teal = flank * fall(h0 - 0.002, h0 + 0.002, abs(p.y - y0));
        if (p.y < y0 - h0) blk = max(blk, flank);
      }
      if (s >= 2.8 && p.y < 0.22) blk = max(blk, flank);
      if (n.y < -0.4) blk = 1.0;                                                          // undersides
      if (s > 0.95 && s < 1.87 && ax < 0.268 && p.y < 0.612 && p.y > 0.2) blk = 1.0;       // cockpit
      if (s > 1.78 && s < 1.95 && n.z > 0.2 && length(vec2(p.x / 0.118, (p.y - 0.842) / 0.098)) < 1.0) blk = 1.0;
      if (n.z > 0.85 && s < 1.45 && ax > 0.3) blk = 1.0;                                  // back of the sidepod inlets
      // race numbers: white on the engine cover and fin, black on the chassis ahead of the cockpit
      if (abs(n.x) > 0.3 && s > 3.2 && s < 3.64 && p.y > 0.45 && p.y < 0.67) {
        float u = p.x > 0.0 ? (s - 3.2) / 0.44 : (3.64 - s) / 0.44;
        white = step(0.5, texture(uNum, vec2(u, (p.y - 0.45) / 0.22)).a);
      }
      if (n.y > 0.55 && s > 0.39 && s < 0.54 && ax < 0.15)
        blk = max(blk, step(0.5, texture(uNum, vec2((p.x + 0.15) / 0.3, (s - 0.39) / 0.15)).a));
    } else if (uPart < 1.5) {                                                             // front wing
      float u = 1.849 + (ax < 0.098 ? 0.7151 + sqrt(0.25 - ax * ax) : 1.225 - 0.2 * ax) - p.z;
      if (ax > 0.25 && u > 0.2) {                                                         // the four flaps
        blk = smoothstep(0.7, 0.86, ax);
        teal = fall(0.013, 0.021, abs(ax - 0.662));
      }
      if (n.y < -0.35) blk = 1.0;
    } else if (uPart < 2.5) {                                                             // halo
      blk = n.y < -0.15 ? 1.0 : 0.0;
    } else if (uPart < 3.5) {                                                             // rear-wing main plane
      blk = 1.0;
    } else {                                                                              // DRS flap: teal on top
      teal = step(0.0, n.y);
      blk = 1.0 - teal;
    }
    col = mix(mix(vec3(0.6, 0.62, 0.64), vec3(0.012), blk), uAccent, teal);
    rough = mix(mix(0.2, 0.42, blk), 0.24, teal);
    metal = mix(mix(0.9, 0.3, blk), 0.3, teal);
    coat = mix(1.0, 0.5, blk * (1.0 - teal));
    if (white > 0.5) { col = vec3(0.9); rough = 0.3; metal = 0.0; coat = 1.0; }
  }`;

// race number for the paint (alpha = digits), stretched to the broad W10 figures
function f1NumberTexture(n) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.font = '800 168px "Barlow Condensed", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.translate(128, 64); g.scale(1.3, 1);
  g.fillText(String(n), 0, 8);
  return new THREE.CanvasTexture(c);
}

const F1_WHEEL_MAT = {
  rim:   new THREE.MeshStandardMaterial({ color: 0x17181b, metalness: 0.6, roughness: 0.38, side: THREE.DoubleSide }),
  lip:   new THREE.MeshStandardMaterial({ color: F1_TEAL, metalness: 0.3, roughness: 0.3 }),
  nut:   new THREE.MeshStandardMaterial({ color: 0x2b2d31, metalness: 0.8, roughness: 0.3 }),
  dot:   new THREE.MeshStandardMaterial({ color: 0xc8f000, emissive: 0x6a8000, roughness: 0.4 }),
  scoop: new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.5, side: THREE.DoubleSide }),
  band:  new Map()
};

// 13" OZ wheel on a 670 mm Pirelli: lathe-turned tyre with the compound band on both sidewalls, recessed spokes
// behind the teal lip (FIA rim-spoke exclusion 25 mm front / 30 mm rear), single centre-lock nut, brake duct.
// sx = +1 for a wheel on the car's left. The brake duct sits in the non-spinning group and steers with the wheel.
function createF1Wheel(front, sx, bandColor) {
  // complete wheel 374 / 459 mm wide (the band 0.3 mm proud of the widest point keeps the car inside 2.000 m)
  const R = 0.335, hw = front ? 0.1871 : 0.2296, rim = front ? 0.174 : 0.2146, tw = hw - 0.0625, bead = rim + 0.003;
  const group = new THREE.Group(), side = new THREE.Group(), spin = new THREE.Group();
  side.scale.x = sx;                          // built for the left side, mirrored for the right
  group.add(side); side.add(spin);
  const { rim: darkRim, lip: tealMat } = F1_WHEEL_MAT;
  const carbon = MAT.carbon;
  // tyre profile [radius, axial] over the outer sidewall, bead to tread: the sidewall bulges to the full width at
  // R 265 mm, then the shoulder rolls round to the flat tread
  const wall = [[0.179, bead], [0.186, bead + 0.4 * (hw - bead)], [0.2, bead + 0.75 * (hw - bead)],
    [0.22, bead + 0.92 * (hw - bead)], [0.245, hw - 0.0003], [0.265, hw]];
  for (let k = 1; k <= 8; k++) {
    const th = (1 - k / 8) * Math.PI / 2;
    wall.push([0.265 + 0.07 * Math.cos(th) ** (2 / 2.6), tw + 0.0625 * Math.sin(th) ** (2 / 2.6)]);
  }
  const prof = [...wall.map(([r, a]) => [r, -a]), [0.3351, -tw * 0.5], [0.3352, 0], [0.3351, tw * 0.5], ...wall.slice().reverse()];
  const lathe = (pts, seg = 72) => new THREE.LatheGeometry(pts.map(([r, a]) => new THREE.Vector2(r, a)), seg).rotateZ(-Math.PI / 2);
  addPart(spin, lathe(prof), MAT.tire);
  // compound band, laid on the sidewall 0.6 mm proud
  const wallAt = r => { for (let i = 1; i < wall.length; i++) if (r <= wall[i][0]) return lerp(wall[i - 1][1], wall[i][1], (r - wall[i - 1][0]) / (wall[i][0] - wall[i - 1][0])); return tw; };
  const bandPts = [];
  for (let r = 0.262; r <= 0.2861; r += 0.004) bandPts.push([r, wallAt(r) + 0.0003]);
  if (!F1_WHEEL_MAT.band.has(bandColor)) F1_WHEEL_MAT.band.set(bandColor, new THREE.MeshStandardMaterial({ color: bandColor, roughness: 0.6 }));
  const bandMat = F1_WHEEL_MAT.band.get(bandColor);
  addPart(spin, lathe(bandPts.slice().reverse()), bandMat);
  addPart(spin, lathe(bandPts.map(([r, a]) => [r, -a])), bandMat);
  // rim: barrel, teal outer lip, dark inner flange
  addPart(spin, new THREE.CylinderGeometry(0.1655, 0.1655, 2 * rim, 48, 1, true).rotateZ(Math.PI / 2), darkRim);
  addPart(spin, lathe([[0.163, rim - 0.002], [0.1815, rim - 0.002], [0.1815, rim + 0.009], [0.163, rim + 0.009]], 64), tealMat);
  addPart(spin, lathe([[0.163, -rim - 0.009], [0.1815, -rim - 0.009], [0.1815, -rim + 0.002], [0.163, -rim + 0.002]], 48), darkRim);
  // spokes recessed behind the exclusion depth, hub and nut with its yellow-green retention dot
  const face = rim + 0.009 - (front ? 0.025 : 0.03);
  for (let k = 0; k < 10; k++) {
    const a = k * Math.PI / 5;
    addPart(spin, new THREE.BoxGeometry(0.012, 0.106, 0.016), darkRim, face - 0.006, Math.sin(a) * 0.112, Math.cos(a) * 0.112, -a);
  }
  addPart(spin, new THREE.CylinderGeometry(0.062, 0.068, 0.03, 24).rotateZ(Math.PI / 2), darkRim, face - 0.01);
  const nutOut = rim + 0.004;                 // outer face of the nut, inside the rim's outer face
  addPart(spin, new THREE.CylinderGeometry(0.045, 0.045, 0.045, 6).rotateZ(Math.PI / 2), F1_WHEEL_MAT.nut, nutOut - 0.0225);
  addPart(spin, new THREE.CircleGeometry(0.013, 16).rotateY(Math.PI / 2), F1_WHEEL_MAT.dot, nutOut + 0.0003);
  // brake drum behind the spokes, its vanes showing through
  addPart(spin, new THREE.CylinderGeometry(0.158, 0.158, 0.02, 40).rotateZ(Math.PI / 2), carbon, face - 0.07);
  for (let k = 0; k < 16; k++) {
    const a = k * Math.PI / 8;
    addPart(spin, new THREE.BoxGeometry(0.02, 0.07, 0.004), carbon, face - 0.05, Math.sin(a) * 0.12, Math.cos(a) * 0.12, -a);
  }
  // brake duct on the inboard side (inside the R180 / R330 volumes and 120 mm from the rim, Art. 11.4)
  const inb = -rim - 0.009;
  if (front) {
    addPart(side, new THREE.CylinderGeometry(0.156, 0.156, 0.085, 32).rotateZ(Math.PI / 2), carbon, inb - 0.05);
    const scoop = addPart(side, new THREE.CylinderGeometry(0.038, 0.044, 0.09, 16, 1, true), F1_WHEEL_MAT.scoop, inb - 0.065, 0.02, 0.135, Math.PI / 2);
    scoop.scale.set(0.8, 1, 2);
    addPart(side, sideExtrude([[0.2, -0.13], [0.2, 0.12], [0.05, 0.165], [-0.13, 0.12], [-0.16, -0.05], [-0.06, -0.15]], 0.006), carbon, inb - 0.1);
    addPart(side, new THREE.BoxGeometry(0.05, 0.005, 0.17), carbon, inb - 0.075, 0.135, 0.07);
  } else {
    addPart(side, new THREE.CylinderGeometry(0.152, 0.152, 0.07, 32).rotateZ(Math.PI / 2), carbon, inb - 0.04);
    addPart(side, sideExtrude([[0.29, -0.15], [0.3, 0.15], [-0.05, 0.16], [-0.17, 0.08], [-0.17, -0.1], [-0.05, -0.16]], 0.008), carbon, inb - 0.085);
    for (const y of [0.075, 0.11, 0.145]) addPart(side, new THREE.BoxGeometry(0.06, 0.005, 0.26 - y), carbon, inb - 0.12, y, 0.14 - y / 3);
  }
  mergeByMaterial(spin);
  spin.userData.keep = true;
  mergeByMaterial(side);
  return { group, spin, r: R };
}

// Merge the static meshes under a group into one mesh per material (keeps the draw calls down); a child whose
// userData.keep is set is left alone with everything below it.
function mergeByMaterial(group) {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert(), buckets = new Map(), done = [];
  group.traverse(m => {
    if (!m.isMesh) return;
    for (let o = m; o !== group; o = o.parent) if (o.userData.keep) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    if (!buckets.has(m.material)) buckets.set(m.material, []);
    buckets.get(m.material).push(g);
    done.push(m);
  });
  for (const m of done) m.parent.remove(m);
  for (const o of [...group.children]) if (o.isGroup && !o.userData.keep && o.children.length === 0) group.remove(o);
  for (const [mat, geos] of buckets) {
    const count = geos.reduce((n, g) => n + g.attributes.position.count, 0);
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);
    let o = 0;
    for (const g of geos) {
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      o += g.attributes.position.count;
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    addPart(group, merged, mat);
  }
}

function createOpenWheelCar(number, tcamColor) {
  const car = new THREE.Group();
  // reference-plane frame: y = height above the reference plane, tilted nose-down by the static rake
  const ref = new THREE.Group();
  ref.rotation.x = F1_RAKE;
  ref.position.y = F1_HF + F1_ZF * Math.sin(F1_RAKE);
  car.add(ref);
  ref.updateMatrix();
  const fromRoad = ref.matrix.clone().invert();
  const road = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(fromRoad);   // road frame -> reference frame
  const Z = s => F1_ZF - s;                                                        // s = metres behind the front axle
  const V = (x, y, s) => new THREE.Vector3(x, y, Z(s));
  const toRoad = (x, y, s) => V(x, y, s).applyMatrix4(ref.matrix);                // reference frame -> road frame
  const numTex = f1NumberTexture(number);
  const paint = (part, side = THREE.FrontSide) => proceduralPaint(F1_LIVERY_GLSL, { uPart: part, uAccent: new THREE.Color(F1_TEAL), uNum: numTex }, { side });
  const body = paint(0), fwPaint = paint(1, THREE.DoubleSide), haloPaint = paint(2);
  const rwPaint = paint(3, THREE.DoubleSide), flapPaint = paint(4, THREE.DoubleSide);
  const black = MAT.carbon;
  const inner = new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.7, side: THREE.BackSide });
  const teal = new THREE.MeshPhysicalMaterial({ color: F1_TEAL, metalness: 0.3, roughness: 0.24, clearcoat: 1 });
  const ti = new THREE.MeshStandardMaterial({ color: 0x5c4a3a, metalness: 0.85, roughness: 0.35, side: THREE.DoubleSide });   // heat-tinted titanium
  // vertical plate along a plan line a -> b ({x, s}); pts are [u, y] with u metres along the line
  const vPlate = (pts, thick, a, b, mat) => {
    const dx = b.x - a.x, dz = -(b.s - a.s), L = Math.hypot(dx, dz);
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([u, y]) => new THREE.Vector2(u, y))), { depth: thick, bevelEnabled: false });
    g.translate(0, 0, -thick / 2).rotateY(Math.atan2(-dz / L, dx / L)).translate(a.x, 0, Z(a.s));
    return addPart(ref, g, mat);
  };
  // horizontal plate from a plan outline of [x, s] points, bottom at y0
  const hPlate = (pts, y0, thick, mat) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, s]) => new THREE.Vector2(x, -Z(s)))), { depth: thick, bevelEnabled: false });
    return addPart(ref, g.rotateX(-Math.PI / 2).translate(0, y0, 0), mat);
  };
  // side profile of [s, y] points extruded across x, centred at x
  const sPlate = (pts, thick, x, mat) => addPart(ref, sideExtrude(pts.map(([s, y]) => [Z(s), y]), thick, x), mat);
  // streamlined member from a to b, chord laid along the airflow
  const member = (a, b, chord, thick, mat = black) => {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length();
    const yv = d.clone().normalize(), zv = new THREE.Vector3(0, 0, 1).addScaledVector(yv, -yv.z);
    if (zv.lengthSq() < 1e-6) zv.set(1, 0, 0);
    zv.normalize();
    const xv = new THREE.Vector3().crossVectors(yv, zv);
    const m = addPart(ref, new THREE.CylinderGeometry(0.5, 0.5, len, 10).scale(thick, 1, chord), mat);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xv, yv, zv));
    m.position.copy(a).add(b).multiplyScalar(0.5);
    return m;
  };
  // superellipse ring in the plane x = const: centre (zc, yc), half sizes hz, hy
  const ringYZ = (x, zc, yc, hz, hy, p = 2.5, n = 24) => Array.from({ length: n }, (_, i) => {
    const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    return new THREE.Vector3(x, yc + hy * Math.sign(s) * Math.abs(s) ** (2 / p), zc + hz * Math.sign(c) * Math.abs(c) ** (2 / p));
  });

  // --- survival cell and nose: one skin from the nose tip to the roll hoop, the cockpit opening cut into it
  const cT = spline([[-1.06, 0.22], [-1.0, 0.232], [-0.96, 0.241], [-0.8, 0.276], [-0.6, 0.328], [-0.4, 0.384], [-0.2, 0.448], [-0.05, 0.505], [0, 0.522], [0.2, 0.572], [0.375, 0.61], [0.6, 0.622], [1.95, 0.622]]);
  const cB = spline([[-1.06, 0.135], [-0.96, 0.135], [-0.8, 0.139], [-0.5, 0.149], [-0.2, 0.158], [0, 0.163], [0.2, 0.158], [0.43, 0.12], [0.6, 0.075], [0.8, 0.035], [0.95, 0.018], [1.95, 0.018]]);
  const cW = spline([[-1.06, 0.0675], [-1.02, 0.092], [-0.96, 0.12], [-0.85, 0.124], [-0.7, 0.127], [-0.5, 0.131], [-0.3, 0.139], [-0.15, 0.151], [0, 0.176], [0.2, 0.192], [0.4, 0.208], [0.6, 0.222], [0.8, 0.234], [0.955, 0.246], [1.05, 0.272], [1.15, 0.3], [1.3, 0.322], [1.5, 0.332], [1.83, 0.332], [1.95, 0.3]]);
  const cP = spline([[-1.06, 2.3], [-0.5, 2.4], [-0.15, 2.8], [0, 3.5], [0.5, 4], [0.95, 4.5], [1.05, 5.5], [1.85, 5.5], [1.95, 4]]);
  const cTap = spline([[-1.06, 0.3], [-0.3, 0.28], [-0.1, 0.2], [0, 0.12], [0.5, 0.11], [0.95, 0.1], [1.1, 0.05], [1.95, 0.05]]);
  const cUnd = spline([[-1.06, 0.05], [0, 0.04], [0.95, 0.02], [1.95, 0]]);
  const rimY = spline([[0.95, 0.622], [1.06, 0.6], [1.2, 0.585], [1.6, 0.585], [1.75, 0.595], [1.87, 0.622]]);
  const opening = spline([[0.95, 0.19], [1.12, 0.235], [1.3, 0.262], [1.875, 0.265]]);
  const cockpitF = s => smoothstep(0.95, 1.01, s) * (1 - smoothstep(1.825, 1.875, s));
  const NO = 22, NI = 10, FLOOR = 0.3;
  const chassisRing = s => {
    let W = cW(s), T = cT(s), B = cB(s);
    if (s < -1.06) {                                    // rounded nose tip, 50 mm ahead of plane D-D
      const k = Math.sqrt(Math.max(0, 1 - ((-1.06 - s) / 0.05) ** 2)), yt = 0.178;
      W = Math.max(W * k, 0.004); T = yt + (T - yt) * Math.max(k, 0.08); B = yt - (yt - B) * Math.max(k, 0.08);
    }
    const p = cP(s), tap = cTap(s), und = cUnd(s), f = cockpitF(s), O = opening(s);
    const Wf = W / (1 - (tap + und) / 2);              // superellipse half-width giving the true maximum W
    const vAt = a => { const sn = Math.sin(a); return Math.sign(sn) * Math.abs(sn) ** (2 / p); };
    const xAt = a => { const v = vAt(a); return Wf * Math.abs(Math.cos(a)) ** (2 / p) * (1 - tap * (v + 1) / 2 - und * (1 - v) / 2); };
    // rim of the cockpit opening: the angle where the outer skin reaches x = O
    let lo = 0, hi = Math.PI / 2;
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (xAt(m) > O) lo = m; else hi = m; }
    const ar = Math.max(0.15, f > 0 ? lo : Math.min(lo, 1.0)), vr = vAt(ar);
    if (f > 0) T = lerp(T, (2 * rimY(s) - B * (1 - vr)) / (1 + vr), f);   // lift the skin so the rim sits at rimY
    const yc = (T + B) / 2, hh = (T - B) / 2;
    const half = [];
    for (let i = 0; i < NO; i++) { const a = -Math.PI / 2 + (ar + Math.PI / 2) * i / (NO - 1); half.push([xAt(a), yc + hh * vAt(a)]); }
    const [xr, yr] = half[NO - 1];
    for (let j = 1; j <= NI; j++) {
      const w = j / NI, a = ar + (Math.PI / 2 - ar) * w;
      const skin = [xAt(a), yc + hh * vAt(a)];
      const t = w <= 0.6 ? w / 0.6 : (w - 0.6) / 0.4;
      const cock = w <= 0.6 ? [xr - 0.012 * Math.sin(t * Math.PI / 2), yr - (yr - FLOOR) * t] : [(xr - 0.012) * (1 - t), FLOOR];
      half.push([lerp(skin[0], cock[0], f), lerp(skin[1], cock[1], f)]);
    }
    half[half.length - 1][0] = 0;
    const ring = half.map(([x, y]) => new THREE.Vector3(x, y, Z(s)));
    for (let i = half.length - 2; i > 0; i--) ring.push(new THREE.Vector3(-half[i][0], half[i][1], Z(s)));
    return ring;
  };
  const cs = [-1.11, -1.109, -1.106, -1.1, -1.092, -1.082, -1.07];
  for (let s = -1.06; s < 1.95; s += 0.02) cs.push(s);
  cs.push(0.955, 0.97, 0.985, 1.0, 1.84, 1.85, 1.86, 1.87, 1.95);
  cs.sort((a, b) => a - b);
  addPart(ref, loftGeometry(cs.filter((s, i) => i === 0 || s - cs[i - 1] > 0.0015).map(chassisRing)), body);

  // --- sidepods, engine cover and airbox: one skin from the sidepod inlets to the gearbox
  const pX   = spline([[1.4, 0.595], [1.55, 0.6], [1.7, 0.597], [1.86, 0.585], [2.0, 0.572], [2.15, 0.552], [2.3, 0.525], [2.5, 0.48], [2.7, 0.425], [2.9, 0.36], [3.1, 0.3], [3.3, 0.245], [3.45, 0.21], [3.6, 0.18], [3.72, 0.16]]);
  const pH   = spline([[1.4, 0.6], [1.7, 0.599], [1.86, 0.595], [2.0, 0.588], [2.15, 0.578], [2.3, 0.565], [2.5, 0.54], [2.7, 0.51], [2.9, 0.47], [3.1, 0.425], [3.3, 0.375], [3.45, 0.34], [3.6, 0.31], [3.72, 0.29]]);
  const pYmw = spline([[1.4, 0.4], [1.7, 0.4], [1.86, 0.392], [2.0, 0.385], [2.3, 0.365], [2.7, 0.335], [3.1, 0.295], [3.45, 0.26], [3.72, 0.235]]);
  const pXc  = spline([[1.4, 0.46], [1.6, 0.47], [1.86, 0.455], [2.0, 0.43], [2.15, 0.39], [2.3, 0.34], [2.5, 0.27], [2.7, 0.2], [2.9, 0.14], [3.1, 0.09], [3.3, 0.05], [3.6, 0.015], [3.72, 0]]);
  const pXin = spline([[1.4, 0.3], [1.81, 0.3], [1.85, 0.22], [1.9, 0.1], [2.0, 0]]);
  const pYin = spline([[1.4, 0.25], [1.81, 0.25], [1.85, 0.45], [1.9, 0.55], [2.0, 0.55]]);
  const pHe  = spline([[1.4, 0.25], [1.81, 0.25], [1.825, 0.62], [1.835, 0.9], [1.845, 0.945], [1.9, 0.948], [2.15, 0.945], [2.3, 0.935], [2.5, 0.91], [2.7, 0.875], [2.9, 0.82], [3.1, 0.745], [3.3, 0.665], [3.45, 0.6], [3.6, 0.53], [3.72, 0.46]]);
  const pWe  = spline([[1.4, 0.2], [1.81, 0.2], [1.835, 0.17], [1.86, 0.165], [2.15, 0.165], [2.3, 0.162], [2.5, 0.152], [2.7, 0.14], [2.9, 0.125], [3.1, 0.11], [3.3, 0.095], [3.45, 0.085], [3.6, 0.075], [3.72, 0.065]]);
  const pXf  = spline([[1.4, 0.4], [1.7, 0.38], [2.0, 0.36], [2.3, 0.33], [2.7, 0.28], [3.1, 0.22], [3.45, 0.17], [3.72, 0.14]]);
  const NB = 6, NF = 12, NT = 44, YB = 0.062;
  const podHalf = s => {
    const X = pX(s), H = pH(s), ymw = pYmw(s), xc = pXc(s), xin = pXin(s), yin = pYin(s), He = pHe(s), We = pWe(s), xf = pXf(s);
    const top = x => {
      const pod = x >= xc ? ymw + (H - ymw) * f1se((x - xc) / Math.max(X - xc, 1e-3), 3.2)
                          : yin + (H - yin) * f1se((xc - x) / Math.max(xc - xin, 1e-3), 5);
      return f1smax(pod, 0.3 + (He - 0.3) * f1se(x / We, 2.4), 0.05);
    };
    const half = [];
    for (let k = 0; k < NB; k++) half.push([xf * k / NB, YB]);
    for (let k = 0; k < NF; k++) { const ph = (1 - k / NF) * Math.PI / 2; half.push([xf + (X - xf) * Math.cos(ph), ymw - (ymw - YB) * Math.sin(ph)]); }
    for (let k = 0; k <= NT; k++) { const w = 1 - k / NT, x = X * (0.3 * w + 0.7 * Math.sin(w * Math.PI / 2)); half.push([x, top(x)]); }
    return half;
  };
  const podRing = s => {
    const half = podHalf(s), ring = half.map(([x, y]) => new THREE.Vector3(x, y, Z(s)));
    for (let i = half.length - 2; i > 0; i--) ring.push(new THREE.Vector3(-half[i][0], half[i][1], Z(s)));
    return ring;
  };
  const ps = [];
  for (let s = 1.4; s < 3.72; s += 0.02) ps.push(s);
  ps.push(1.825, 1.835, 1.845, 1.855, 1.865, 3.72);
  ps.sort((a, b) => a - b);
  addPart(ref, loftGeometry(ps.filter((s, i) => i === 0 || s - ps[i - 1] > 0.0015).map(podRing)), body);
  // sidepod inlets: the pod section above the lower lip, carried forward to an upper lip swept back at 75 deg
  // (Art. 3.5.4 / 3.5.5); silver outside, black inside
  {
    const half = podHalf(1.4), ylo = 0.365, xin = 0.315;
    const out = half.filter(([x, y]) => x > xin && y > ylo);
    const ring2 = [];
    const xl = out[0][0];
    for (let k = 0; k <= 5; k++) ring2.push([xin + (xl - xin) * k / 5, ylo]);
    ring2.push(...out.slice(1));
    const yt = ring2[ring2.length - 1][1];
    for (let k = 1; k < 5; k++) ring2.push([xin, yt + (ylo - yt) * k / 5]);
    for (const sx of [-1, 1]) {
      const front = ring2.map(([x, y]) => V(sx * x, y, 1.27 + (x - 0.32) * 0.268 + (0.6 - y) * 0.1));
      const back = ring2.map(([x, y]) => V(sx * x, y, 1.41));
      const g = loftGeometry([front, back], { caps: false });
      addPart(ref, g, body);
      addPart(ref, g, inner);
    }
  }
  // airbox inlet lip and splitter
  {
    const pts = [];
    for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2; pts.push(V(0.118 * Math.cos(a), 0.842 + 0.098 * Math.sin(a), 1.845 - 0.008 * Math.sin(a))); }
    addPart(ref, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 64, 0.011, 8, true), body);
    addPart(ref, new THREE.BoxGeometry(0.012, 0.19, 0.06), black, 0, 0.842, Z(1.875));
  }
  // shark fin on the centre line, no wider than 125 mm (3.5.1b): flat at the roll-hoop height, then its trailing
  // edge just inside the Art. 3.5.1c line down to the engine cover
  {
    const lim = s => 0.65 + 0.3947 * (3.698 - s) - 0.004;
    const pts = [[2.1, 0.6], [2.1, 0.947], [2.93, 0.947]];
    for (let s = 2.96; s <= 3.66; s += 0.05) pts.push([s, Math.min(0.947, lim(s))]);
    pts.push([3.7, 0.5], [3.0, 0.55]);
    sPlate(pts, 0.008, 0, body);
  }

  // --- floor: stepped plane 50 mm up, the reference-plane keel with its plank, the T-tray splitter, the diffuser
  {
    const edge = [[0.2, 0.95], [0.4, 0.95], [0.55, 0.8], [0.72, 0.78], [0.8, 0.85], [0.8, 2.9], [0.78, 3.05], [0.72, 3.18], [0.62, 3.26], [0.56, 3.36], [0.55, 3.523], [0.2, 3.523]];
    hPlate([...edge, ...edge.slice().reverse().map(([x, s]) => [-x, s])], 0.05, 0.012, black);
    const rr = (w, s0, s1, r) => {                     // rounded-front rectangle in plan
      const pts = [];
      for (let k = 0; k <= 6; k++) { const a = k / 6 * Math.PI / 2; pts.push([w - r + r * Math.sin(a), s0 + r - r * Math.cos(a)]); }
      pts.push([w, s1], [-w, s1]);
      for (let k = 0; k <= 6; k++) { const a = (1 - k / 6) * Math.PI / 2; pts.push([-(w - r + r * Math.sin(a)), s0 + r - r * Math.cos(a)]); }
      return pts;
    };
    hPlate(rr(0.2, 0.43, 3.698, 0.05), 0, 0.062, black);                    // keel on the reference plane
    hPlate(rr(0.27, 0.43, 0.95, 0.06), 0, 0.012, black);                    // T-tray
    hPlate(rr(0.15, 0.43, 3.698, 0.05), -0.01, 0.01, new THREE.MeshStandardMaterial({ color: 0x3a2f26, roughness: 0.85 }));   // plank
    for (const sx of [-1, 1]) {
      addPart(ref, new THREE.BoxGeometry(0.004, 0.025, 2.0), black, sx * 0.8, 0.074, Z(1.95));   // floor edge lip
      for (let k = 0; k < 4; k++) addPart(ref, new THREE.BoxGeometry(0.004, 0.06, 0.11), black, sx * (0.71 - k * 0.03), 0.09, Z(3.0 + k * 0.06), 0, sx * 0.5);
    }
    // diffuser (Art. 3.7.8): roof rising to 175 mm between 175 mm ahead of and 350 mm behind the rear axle
    const ramp = (x0, x1, y0) => {
      const L = Math.hypot(0.525, 0.175 - y0), m = addPart(ref, new THREE.BoxGeometry(x1 - x0, 0.008, L), black, (x0 + x1) / 2, (y0 + 0.175) / 2 + 0.004, Z(3.698 + 0.0875));
      m.rotation.x = -Math.atan2(0.175 - y0, 0.525);
    };
    ramp(-0.2, 0.2, 0.0);
    for (const sx of [-1, 1]) {
      ramp(sx > 0 ? 0.2 : -0.525, sx > 0 ? 0.525 : -0.2, 0.05);
      for (const x of [0.2, 0.33, 0.43]) sPlate([[3.45, 0.012], [4.048, 0.012], [4.048, 0.178], [3.523, 0.055]], 0.005, sx * x, black);
      sPlate([[3.3, 0.05], [4.048, 0.02], [4.048, 0.198], [3.6, 0.12], [3.3, 0.09]], 0.008, sx * 0.521, black);
    }
  }

  // --- bargeboards, pre-bargeboard vanes, sidepod turning vane and boomerang (Art. 3.5.5 / 3.5.6)
  for (const sx of [-1, 1]) {
    vPlate([[0, 0.062], [0, 0.18], [0.04, 0.3], [0.44, 0.33], [0.47, 0.062]], 0.006, { x: sx * 0.6, s: 0.78 }, { x: sx * 0.7, s: 1.25 }, black);
    for (let k = 0; k < 3; k++) {
      vPlate([[0, 0.012], [0.03, 0.17 + 0.04 * k], [0.3, 0.2 + 0.04 * k], [0.31, 0.012]], 0.005, { x: sx * (0.25 + 0.08 * k), s: 0.47 + 0.04 * k }, { x: sx * (0.3 + 0.08 * k), s: 0.78 + 0.04 * k }, black);
    }
    vPlate([[0, 0.07], [0.03, 0.42], [0.1, 0.44], [0.15, 0.07]], 0.006, { x: sx * 0.61, s: 1.2 }, { x: sx * 0.63, s: 1.35 }, black);
    const boom = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8, x = sx * (0.42 + 0.3 * t);
      boom.push(foilRing(V(x, 0.43 - 0.03 * t + 0.02 * Math.sin(t * Math.PI), 1.12 + 0.07 * t), 0.1, 0.12, 0.08, 0.04, 16));
    }
    addPart(ref, loftGeometry(boom), black);
  }

  // --- front wing: FIA centre section, then main plane and four flaps per side, endplates and footplates
  {
    const xs = [];
    for (let x = -0.25; x <= 0.2501; x += 0.02) xs.push(+x.toFixed(4));
    xs.push(-0.098, 0.098);
    xs.sort((a, b) => a - b);
    addPart(ref, loftGeometry(xs.map(x => F1_NEUTRAL.map(([px, pz]) => new THREE.Vector3(x, 0.08665 + pz / 1000, F1_ZF + f1Periph(Math.abs(x)) - (px + 239.36) / 1000)))), fwPaint);
    // element stack at span ax: main-plane leading edge on the periphery and its underside 77 mm up, each flap
    // starting over the trailing edge of the one ahead (12 mm overlap, 9 mm slot), all inside the 575 mm deep band;
    // flap incidences scaled until the top flap's trailing edge reaches yTop - the high inboard humps falling away
    // toward the endplates
    const yTop = spline([[0.25, 0.27], [0.28, 0.292], [0.34, 0.286], [0.45, 0.252], [0.6, 0.224], [0.75, 0.206], [0.86, 0.2], [0.93, 0.214]]);
    const shape = [0.42, 0.68, 0.87, 1.0];
    const stack = ax => {
      const c0 = lerp(0.24, 0.235, smoothstep(0.25, 0.4, ax)), a0 = lerp(0.04, 0.09, smoothstep(0.25, 0.45, ax));
      const y0 = 0.077 - f1FoilLow(c0, a0, 0.09, 0.045) + 0.008 * smoothstep(0.86, 0.93, ax);
      const tuck = smoothstep(0.252, 0.29, ax);           // flaps roll down into the main plane at their inboard ends
      const chords = [0.104, 0.096, 0.089, 0.084].map(c => c * lerp(0.8, 1, smoothstep(0.25, 0.4, ax)) * lerp(0.45, 1, tuck));
      const build = A => {
        const els = [{ u: 0, y: y0, a: a0, c: c0 }];
        for (let k = 0; k < 4; k++) {
          const e = els[k];
          els.push({ u: e.u + e.c * Math.cos(e.a) - 0.012, y: e.y + e.c * Math.sin(e.a) + 0.009, a: A * shape[k], c: chords[k] });
        }
        return els;
      };
      let lo = 0, hi = 1.5;
      const top = lerp(y0 + 0.07, yTop(ax), smoothstep(0.252, 0.29, ax));
      for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2, e = build(m)[4]; if (e.y + e.c * Math.sin(e.a) > top) hi = m; else lo = m; }
      return build(lo);
    };
    const spanX = [];
    for (let ax = 0.252; ax < 0.926; ax += 0.012) spanX.push(ax);
    spanX.push(0.926);
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        const rings = spanX.filter(ax => k === 0 || ax > 0.256).map(ax => {
          const e = stack(ax)[k];
          return foilRing(new THREE.Vector3(sx * ax, e.y, F1_ZF + f1Periph(ax) - e.u), e.c, e.a, k ? 0.1 : 0.09, k ? 0.05 : 0.045, 28);
        });
        addPart(ref, loftGeometry(rings), fwPaint);
      }
      // slot-gap separators (Art. 3.3.6): short brackets tying the trailing edges of the upper flaps together
      for (const ax of [0.4, 0.58, 0.78]) {
        const els = stack(ax), z0 = F1_ZF + f1Periph(ax);
        const te = e => new THREE.Vector3(sx * ax, e.y + e.c * Math.sin(e.a) - 0.004, z0 - e.u - e.c * Math.cos(e.a) + 0.012);
        member(te(els[2]), te(els[4]), 0.016, 0.003, MAT.spokeDark);
      }
      // endplate on the 910-950 mm band with its outward curl; footplate and its fence below (Art. 3.3.5)
      const zf = F1_ZF + 1.039, zr = F1_ZF + 0.464;
      addPart(ref, sideExtrude([[zf, 0.076], [zf, 0.24], [zf - 0.025, 0.262], [zr + 0.04, 0.268], [zr, 0.255], [zr - 0.004, 0.08]], 0.012, sx * 0.93), black);
      const curl = addPart(ref, new THREE.BoxGeometry(0.05, 0.006, 0.34), black, sx * 0.952, 0.257, zf - 0.19);
      curl.rotation.z = -sx * 0.5;
      hPlate([[sx * 0.9, -1.03], [sx * 0.995, -1.0], [sx * 0.998, -0.5], [sx * 0.9, -0.47]], 0.076, 0.008, black);
      addPart(ref, new THREE.BoxGeometry(0.005, 0.04, 0.12), black, sx * 0.996, 0.1, Z(-0.98));
      // strakes under the main plane (Art. 3.3.7): two per side
      for (const x of [0.56, 0.72]) {
        const z0 = F1_ZF + f1Periph(x);
        addPart(ref, sideExtrude([[z0 - 0.03, 0.092], [z0 - 0.2, 0.094], [z0 - 0.2, 0.076], [z0 - 0.05, 0.076]], 0.005, sx * x), black);
      }
      // nose pylons: two sections no thicker than 25 mm, 4500 mm2 together at 125-135 mm (Art. 3.3.8)
      sPlate([[-1.085, 0.152], [-0.972, 0.15], [-0.972, 0.085], [-1.085, 0.106]], 0.02, sx * 0.07, black);
    }
  }

  // --- the cape under the nose, down to the Art. 3.4.3 exclusion line, and the nose camera pods (position 2)
  {
    const yEx = s => 0.135 - (s + 0.45) * 0.04;
    for (const sx of [-1, 1]) {
      sPlate([[-0.56, cB(-0.56) + 0.01], [0.34, cB(0.34) + 0.01], [0.34, yEx(0.34) + 0.004], [-0.45, yEx(-0.45) + 0.004], [-0.56, 0.15]], 0.006, sx * 0.112, black);
      addPart(ref, new THREE.BoxGeometry(0.03, 0.035, 0.1), black, sx * 0.165, 0.345, Z(-0.33));
      addPart(ref, new THREE.BoxGeometry(0.045, 0.012, 0.05), black, sx * 0.14, 0.345, Z(-0.33));
    }
    const cape = hPlate([[0.112, -0.5], [0.112, 0.34], [-0.112, 0.34], [-0.112, -0.5]], 0, 0.006, black);
    cape.geometry.translate(0, 0, -Z(-0.08)).rotateX(-0.04).translate(0, yEx(-0.08) + 0.004, Z(-0.08));
  }

  // --- cockpit: halo, headrest, helmet, steering wheel, mirrors; cameras and antenna
  {
    // halo (FIA standard part): front fixing 975 mm ahead of C-C at 640 mm, rear mounting faces at 675 mm
    const hoop = [[0, 0.995, 0.815], [0.09, 1.02, 0.817], [0.165, 1.075, 0.818], [0.22, 1.15, 0.818], [0.255, 1.25, 0.817], [0.275, 1.37, 0.815], [0.283, 1.5, 0.812], [0.282, 1.62, 0.808], [0.275, 1.72, 0.8], [0.268, 1.79, 0.78], [0.262, 1.84, 0.745], [0.258, 1.875, 0.7], [0.256, 1.893, 0.672]];
    const pts = [...hoop.slice().reverse().map(([x, s, y]) => V(-x, y, s)), ...hoop.slice(1).map(([x, s, y]) => V(x, y, s))];
    addPart(ref, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, 0.027, 12, false), haloPaint);
    const pillar = [[0.635, 0.84, 0.032, 0.075], [0.66, 0.86, 0.031, 0.06], [0.69, 0.885, 0.029, 0.045], [0.73, 0.92, 0.027, 0.035], [0.77, 0.955, 0.027, 0.03], [0.80, 0.982, 0.027, 0.028], [0.825, 1.005, 0.026, 0.026]];
    addPart(ref, loftGeometry(pillar.map(([y, s, hx, hz]) => Array.from({ length: 20 }, (_, i) => { const a = i / 20 * Math.PI * 2; return V(hx * Math.cos(a), y, s - hz * Math.sin(a)); }))), haloPaint);
    for (const sx of [-1, 1]) addPart(ref, new THREE.BoxGeometry(0.07, 0.06, 0.08), black, sx * 0.256, 0.645, Z(1.893));
    addPart(ref, new THREE.CylinderGeometry(0.014, 0.014, 0.04, 10).rotateX(Math.PI / 2), black, 0, 0.7, Z(0.915));   // camera 1, facing the driver
    // headrest and HANS pads, helmet, steering wheel
    for (const sx of [-1, 1]) addPart(ref, new THREE.BoxGeometry(0.07, 0.11, 0.36), black, sx * 0.205, 0.6, Z(1.64));
    addPart(ref, new THREE.BoxGeometry(0.4, 0.13, 0.09), black, 0, 0.62, Z(1.79));
    const helmet = addPart(ref, new THREE.SphereGeometry(0.135, 28, 18), new THREE.MeshPhysicalMaterial({ color: 0xf2f4f6, roughness: 0.25, clearcoat: 1 }), 0, 0.665, Z(1.57));
    helmet.scale.set(1, 1.02, 1.1);
    const visor = addPart(ref, new THREE.SphereGeometry(0.1375, 28, 8, Math.PI / 2 - 0.85, 1.7, 1.15, 0.42), MAT.glass, 0, 0.665, Z(1.57));
    visor.scale.copy(helmet.scale);
    const wheelS = addPart(ref, new THREE.BoxGeometry(0.27, 0.13, 0.03), new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.6 }), 0, 0.535, Z(1.2));
    wheelS.rotation.x = 0.45;
    // mirrors (Art. 14.3): 150 x 50 mm glass in a teal housing, lower rear inboard corner 680 mm ahead of C-C,
    // 445 mm out, 610 mm up; rear face at 65 deg to the centre plane
    for (const sx of [-1, 1]) {
      const m = new THREE.Group();
      m.position.set(sx * 0.445, 0.61, Z(1.13));
      m.rotation.y = sx * 25 * Math.PI / 180;
      ref.add(m);
      const rings = [];
      for (let k = 0; k <= 10; k++) { const t = k / 10; rings.push(ringYZ(sx * 0.16 * t, 0.04, 0.035, 0.04 * (0.85 + 0.15 * Math.sin(t * Math.PI)), 0.035, 3.2, 24)); }
      addPart(m, loftGeometry(rings), teal);
      addPart(m, new THREE.PlaneGeometry(0.15, 0.05), new THREE.MeshStandardMaterial({ color: 0xb8c2cc, metalness: 1, roughness: 0.04 }), sx * 0.08, 0.035, -0.0015, 0, Math.PI, 0);
    }
    for (const sx of [-1, 1]) {
      member(V(sx * 0.53, 0.615, 1.1), V(sx * 0.52, 0.58, 1.33), 0.03, 0.01);
      member(V(sx * 0.46, 0.625, 1.1), V(sx * 0.33, 0.57, 1.12), 0.025, 0.01);
    }
    // T-camera on the roll hoop (position 4, within 80 mm of C-C) and the camera beside the airbox (position 3:
    // 140-300 mm behind C-C, 870 mm up, 120-150 mm out)
    const camMat = new THREE.MeshStandardMaterial({ color: tcamColor, roughness: 0.45, metalness: 0.2 });
    addPart(ref, new THREE.BoxGeometry(0.03, 0.06, 0.09), camMat, 0, 0.975, Z(1.96));
    addPart(ref, new THREE.BoxGeometry(0.26, 0.028, 0.075), camMat, 0, 1.019, Z(1.945));
    for (const sx of [-1, 1]) addPart(ref, new THREE.CylinderGeometry(0.018, 0.018, 0.09, 12).rotateX(Math.PI / 2), camMat, sx * 0.12, 1.019, Z(1.935));
    addPart(ref, new THREE.CylinderGeometry(0.028, 0.028, 0.16, 14).rotateX(Math.PI / 2), black, 0.135, 0.87, Z(2.04));
    addPart(ref, new THREE.CylinderGeometry(0.004, 0.004, 0.17, 6), black, 0, cT(0.06) + 0.085, Z(0.06));   // antenna
  }

  // --- rear: crash structure with the rain light, tailpipe and wastegates
  {
    const cr = [[3.7, 0.1, 0.18, 0.42], [3.9, 0.085, 0.2, 0.395], [4.1, 0.07, 0.22, 0.375], [4.318, 0.06, 0.235, 0.365]];
    addPart(ref, loftGeometry(cr.map(([s, w, b, t]) => superRing(Z(s), { w, b, t, p: 3.2 }, 24))), black);
    addPart(ref, new THREE.BoxGeometry(0.118, 0.09, 0.02), MAT.tail, 0, 0.3, Z(4.325));
    const pipe = addPart(ref, new THREE.CylinderGeometry(0.056, 0.056, 0.26, 24, 1, true), ti, 0, 0.45, Z(3.795));
    pipe.rotation.x = Math.PI / 2 + 0.05;             // 9850 mm2 bore, 2.9 deg tail-up
    addPart(ref, new THREE.CircleGeometry(0.05, 20), new THREE.MeshBasicMaterial({ color: 0x050505 }), 0, 0.452, Z(3.85), 0, Math.PI, 0);
    for (const sx of [-1, 1]) {
      const wg = addPart(ref, new THREE.CylinderGeometry(0.019, 0.019, 0.2, 12, 1, true), ti, sx * 0.075, 0.39, Z(3.8));
      wg.rotation.x = Math.PI / 2;
    }
  }

  // --- rear wing: main plane and DRS flap between 150 and 500 mm behind the axle, 650-870 mm up (Art. 3.6.3),
  //     endplates inside the 3.6.7 diagonals with their LED lights, twin pylons, DRS actuator pod
  const drsFlap = new THREE.Group();
  {
    const xs = [];
    for (let x = -0.505; x <= 0.5051; x += 0.0505) xs.push(x);
    addPart(ref, loftGeometry(xs.map(x => foilRing(V(x, 0.662, 3.85), 0.235, 0.4255, 0.12, 0.08, 32))), rwPaint);
    drsFlap.position.copy(V(0, 0.858, 4.184));        // pivot at the flap's trailing edge, within 20 mm of 870 / 500
    drsFlap.rotation.x = 0.53;
    drsFlap.userData.keep = true;
    addPart(drsFlap, loftGeometry(xs.map(x => foilRing(new THREE.Vector3(x, 0, 0.17), 0.17, 0, 0.1, 0.07, 32))), flapPaint);
    ref.add(drsFlap);
    // endplates (Art. 3.6.7), 18 mm thick: above 500 mm at 507-525 mm out (the wing may be 1050 mm wide there),
    // below it stepped in to 401-419 mm (bodywork at 200-500 mm must lie within 840 mm, and beyond 400 mm);
    // leading edge on the diagonal from the axle line at 370 mm to 190 mm behind it at 870 mm, trailing edges
    // just inside the diagonal from 550 mm behind at 200 mm to 810 mm behind at 870 mm. Side area beyond 400 mm
    // between 300 and 870 mm: 338 000 mm2 (at least 280 000)
    const lead = y => 3.698 + 0.19 * Math.max(0, y - 0.37) / 0.5 + 0.004;
    const trail = y => 4.505 - 0.388 * (0.868 - y);
    for (const sx of [-1, 1]) {
      sPlate([[lead(0.84), 0.84], [lead(0.84) + 0.012, 0.862], [lead(0.84) + 0.03, 0.868], [trail(0.868), 0.868], [trail(0.5), 0.5], [lead(0.5), 0.5]], 0.018, sx * 0.516, black);
      sPlate([[3.76, 0.2], [3.76, 0.51], [trail(0.51), 0.51], [trail(0.2), 0.2]], 0.018, sx * 0.41, black);
      hPlate([[sx * 0.401, 3.76], [sx * 0.525, 3.751], [sx * 0.525, trail(0.5)], [sx * 0.401, trail(0.5)]], 0.5, 0.01, black);
      const led = addPart(ref, new THREE.BoxGeometry(0.018, 0.12, 0.03), MAT.tail, sx * 0.516, 0.76, Z(trail(0.76) - 0.013));
      led.rotation.x = -Math.atan(0.388);
      // pylons (Art. 3.6.6): forward of 200 mm behind the axle below 600 mm (3.6.5), 110 mm of chord at 600-650 mm
      // (4400 mm2 for the pair), that section carried straight up into the main plane
      sPlate([[3.64, 0.37], [3.72, 0.45], [3.8, 0.54], [3.85, 0.6], [3.85, 0.655], [3.857, 0.664], [3.96, 0.684], [3.96, 0.6], [3.895, 0.6], [3.89, 0.5], [3.87, 0.42], [3.82, 0.37]], 0.02, sx * 0.07, black);
    }
    sPlate([[3.87, 0.69], [4.0, 0.722], [4.08, 0.76], [4.1, 0.8], [4.02, 0.81], [3.92, 0.76]], 0.04, 0, black);   // DRS actuator pod
  }

  // --- suspension: high-mounted front wishbones with pushrods, pullrods at the rear (members faired)
  for (const sx of [-1, 1]) {
    const fubj = road(sx * 0.6, 0.535, F1_ZF - 0.01), flbj = road(sx * 0.695, 0.195, F1_ZF + 0.005);
    member(V(sx * 0.12, 0.455, -0.13), fubj, 0.045, 0.014); member(V(sx * 0.15, 0.555, 0.24), fubj, 0.045, 0.014);
    member(V(sx * 0.12, 0.2, -0.16), flbj, 0.045, 0.014); member(V(sx * 0.15, 0.18, 0.26), flbj, 0.045, 0.014);
    member(road(sx * 0.66, 0.215, F1_ZF - 0.04), V(sx * 0.1, 0.535, 0.14), 0.04, 0.018);                 // pushrod
    member(V(sx * 0.13, 0.43, -0.06), road(sx * 0.615, 0.49, F1_ZF + 0.11), 0.035, 0.014);                // track rod
    const rubj = road(sx * 0.57, 0.505, F1_ZR - 0.02), rlbj = road(sx * 0.61, 0.17, F1_ZR + 0.01);
    member(V(sx * 0.18, 0.4, 3.33), rubj, 0.05, 0.014); member(V(sx * 0.14, 0.38, 3.86), rubj, 0.05, 0.014);
    member(V(sx * 0.16, 0.1, 3.25), rlbj, 0.05, 0.014); member(V(sx * 0.12, 0.1, 3.88), rlbj, 0.05, 0.014);
    member(road(sx * 0.55, 0.49, F1_ZR + 0.03), V(sx * 0.11, 0.09, 3.55), 0.04, 0.018);                  // pullrod
    member(V(sx * 0.15, 0.24, 3.9), road(sx * 0.585, 0.33, F1_ZR - 0.14), 0.03, 0.012);                  // toe link
    member(V(sx * 0.12, 0.225, 3.698), road(sx * 0.555, 0.335, F1_ZR), 0.07, 0.07, MAT.spokeDark);       // driveshaft
  }

  mergeByMaterial(ref);

  // --- wheels: front pair first (the steering code relies on it)
  const wheels = [];
  for (const [z, front, tx] of [[F1_ZF, true, 0.8125], [F1_ZR, false, 0.77]]) {
    for (const sx of [-1, 1]) {
      const wh = createF1Wheel(front, sx, 0xf6d21b);
      wh.group.position.set(sx * tx, 0.335, z);
      car.add(wh.group);
      wheels.push(wh);
    }
  }

  car.userData = {
    wheels,
    drsFlap, drsClosed: 0.53, drsOpen: 0.0,                      // flap incidence: 12 mm slot closed, 79 mm open
    dustPoints: [new THREE.Vector3(-0.77, 0.06, F1_ZR - 0.35), new THREE.Vector3(0.77, 0.06, F1_ZR - 0.35)],
    vortexPoints: [toRoad(-0.525, 0.868, 4.505), toRoad(0.525, 0.868, 4.505)],    // rear-wing endplate tips
    onboard: toRoad(0, 1.06, 1.93)                               // the T-camera on top of the roll hoop
  };
  return splitBody(car);
}

/* ---------- 7b. LMDh Endurance Hypercar (Porsche 963, traced from calibrated reference photos) ---------- */
// Official data: 5.100 m long, 2.000 m wide, 1.060 m tall above the reference plane (~1.11 m above the road),
// 3.148 m wheelbase, Michelin 29/71-18 front and 34/71-18 rear (0.71 m tyres).
// The profiles below were traced from side, front and three-quarter photos, scaled on the wheelbase and the tyres
// and corrected for the camera's tilt: 1.09 m front overhang, tail 0.73 m and wing endplates 0.86 m behind the
// rear axle, cowl 0.65 m, front fender crests 0.78 m, rear fender crests 0.83 m, roof 1.11 m, fin 1.115 m.
// The skin is one lofted surface: a height field over the car's plan (bonnet, fender pods, canopy and engine
// cover blended with a smooth max), rolled over at the edges into flanks that hug the arches and carry the deep
// side channel behind the front wheels. Livery, vents and glass are masked per pixel from the body-space position.

// Monotone cubic through [z, value] knots (never overshoots between knots), flat beyond the ends
function spline(knots) {
  knots = [...knots].sort((a, b) => a[0] - b[0]);
  const n = knots.length, xs = knots.map(k => k[0]), ys = knots.map(k => k[1]);
  const h = xs.slice(1).map((x, i) => x - xs[i]);
  const d = h.map((hi, i) => (ys[i + 1] - ys[i]) / hi);
  const m = xs.map((_, i) => {
    if (i === 0) return d[0];
    if (i === n - 1) return d[n - 2];
    if (d[i - 1] * d[i] <= 0) return 0;
    const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1];
    return (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
  });
  return x => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let k = 0;
    while (x > xs[k + 1]) k++;
    const t = (x - xs[k]) / h[k], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * h[k] * m[k] + (3 * t2 - 2 * t3) * ys[k + 1] + (t3 - t2) * h[k] * m[k + 1];
  };
}

const HC_BODY = (() => {
  const ZF = 2.66, ZR = -2.30, WB = 1.574, R = 0.355;     // nose, tail, half wheelbase, tyre radius
  const ARCHES = [[WB, 0.388], [-WB, 0.38]];             // axle z, arch radius about the axle
  const smax = (a, b, k) => { const q = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + q * q * k / 4; };
  const se = (t, p) => (t = Math.abs(t)) >= 1 ? 0 : Math.pow(1 - Math.pow(t, p), 1 / p);   // superellipse section

  // plan view: 2.0 m over both fender pairs, nose corners rounded back, waisted where the side channel starts
  const halfW = z => 0.99
    - 0.13 * smoothstep(2.2, ZF, z) ** 1.6
    - 0.07 * smoothstep(0.5, 0.36, z) * smoothstep(-1.1, -0.6, z)
    - 0.03 * smoothstep(-2.0, ZR, z);
  const sweep = (x, z) => 0.11 * x * x * smoothstep(ZF - 0.55, ZF, z);   // the nose face curves back to its corners

  // crest heights along the car (traced side profile)
  const deck   = spline([[ZF, 0.44], [2.5, 0.455], [2.3, 0.47], [2.0, 0.515], [1.7, 0.57], [1.42, 0.622], [1.1, 0.636], [0.5, 0.638], [-0.5, 0.632], [-1.3, 0.63], [-2.0, 0.625], [ZR, 0.61]]);
  const fCrest = spline([[ZF, 0.42], [2.58, 0.44], [2.5, 0.455], [2.42, 0.48], [2.35, 0.505], [2.27, 0.535], [2.2, 0.565], [2.13, 0.60], [1.98, 0.675], [1.83, 0.73], [1.68, 0.765], [1.53, 0.782], [1.38, 0.778], [1.25, 0.762], [1.1, 0.73], [0.92, 0.67], [0.72, 0.61], [0.5, 0.57]]);
  const fX     = spline([[ZF, 0.64], [2.35, 0.74], [2.0, 0.80], [1.2, 0.815], [0.6, 0.80]]);   // fender-pod crest line
  const fHalf  = spline([[ZF, 0.25], [2.2, 0.29], [1.5, 0.30], [0.7, 0.28]]);
  const rCrest = spline([[0.35, 0.60], [-0.4, 0.70], [-0.8, 0.77], [-1.16, 0.81], [-1.5, 0.828], [-1.75, 0.822], [-1.95, 0.80], [-2.15, 0.765], [ZR, 0.72]]);
  const cover  = spline([[0.05, 1.03], [-0.3, 0.985], [-0.6, 0.925], [-0.9, 0.86], [-1.2, 0.80], [-1.6, 0.735], [-2.0, 0.68], [ZR, 0.645]]);
  const coverW = spline([[0.05, 0.40], [-1.0, 0.36], [-2.0, 0.31], [ZR, 0.29]]);
  const roof   = spline([[1.45, 0.62], [1.3, 0.725], [1.15, 0.835], [1.0, 0.935], [0.88, 1.0], [0.72, 1.05], [0.52, 1.09], [0.32, 1.108], [0.12, 1.105], [-0.08, 1.082], [-0.28, 1.04], [-0.48, 0.98], [-0.7, 0.915], [-0.95, 0.85]]);
  const roofW  = spline([[1.45, 0.50], [1.2, 0.535], [0.9, 0.55], [0.5, 0.548], [0.1, 0.52], [-0.3, 0.45], [-0.6, 0.37], [-0.95, 0.27]]);
  // where the top rolls over into the flank, and the side channel carved into the flank
  const loBase  = spline([[ZF, 0.36], [2.3, 0.40], [2.0, 0.44], [1.15, 0.56], [-1.0, 0.56], [-2.0, 0.52], [ZR, 0.5]]);
  const chDepth = z => 0.25 * smoothstep(0.47, 0.39, z) * smoothstep(-1.15, -0.3, z);
  const chY     = z => 0.40 + 0.07 * smoothstep(0.3, -1.0, z);
  const chHalf  = z => 0.15 - 0.06 * smoothstep(0.2, -1.0, z);

  // Crest height at (x, z) and how far the canopy stands above the rest (> 0 on the canopy)
  function crown(x, z) {
    const ax = Math.abs(x);
    let h = deck(z) - 0.035 * Math.min(1, ax / 0.6) ** 2 * smoothstep(1.2, 1.7, z);   // gently domed bonnet
    if (z > 0.45) h = smax(h, 0.3 + (fCrest(z) - 0.3) * se((ax - fX(z)) / fHalf(z), 3.4), 0.07);
    if (z < 0.4) h = smax(h, 0.3 + (rCrest(z) - 0.3) * se((ax - 0.79) / 0.3, 3.4), 0.07);
    if (z < 0.08) h = smax(h, 0.3 + (cover(z) - 0.3) * se(ax / coverW(z), 2.2), 0.06);
    const c = z < 1.45 && z > -0.95 ? 0.3 + (roof(z) - 0.3) * se(ax / roofW(z), 2.3) : 0;
    return [smax(h, c, 0.05), c - h];
  }
  // top of the wheel-arch opening at z (-1 away from the wheels)
  const archTop = z => {
    for (const [zc, r] of ARCHES) { const dz = z - zc; if (Math.abs(dz) < r) return R + Math.sqrt(r * r - dz * dz); }
    return -1;
  };
  // crest above the shoulder rolls over into the flank; a crest lower than the shoulder stays put
  const shoulder = (y, lo, t) => y > lo ? lo + (y - lo) * se(t, 4) : y;
  // the nose face meets the bonnet over an 8 cm radius
  const noseRoll = (y, z) => {
    const u = (z - ZF + 0.08) / 0.08;
    return u > 0 ? y - 0.08 * (1 - Math.sqrt(Math.max(0, 1 - u * u))) * Math.min(1, Math.max(0, (y - 0.16) / 0.16)) : y;
  };
  const edges = z => {
    const hw = halfW(z), arch = archTop(z);
    const lo = Math.min(Math.max(loBase(z), arch + 0.012), crown(hw, z)[0] - 0.004);
    const bot = Math.min(arch > 0 ? arch : z < -WB ? 0.24 : 0.12, lo - 0.003);
    return { hw, lo, bot };
  };

  // Cross-section at z as [x, y, canopyLift, z']: left flank bottom -> over the top -> right flank bottom
  const NU = 96, NW = 16;
  function section(z) {
    const { hw, lo, bot } = edges(z), ch = chDepth(z), cy = chY(z);
    const pts = [];
    const wall = sx => {
      for (let k = 1; k <= NW; k++) {
        const s = k / NW, y = lo + (bot - lo) * s;
        pts.push([sx * (hw - 0.025 * s * s - ch * se((y - cy) / chHalf(z), 2.2)), y, -1]);
      }
    };
    wall(-1); pts.reverse();
    for (let j = 0; j <= NU; j++) {
      const u = -1 + 2 * j / NU, x = hw * (0.35 * u + 0.65 * Math.sin(u * Math.PI / 2));
      const [y, lift] = crown(x, z);
      pts.push([x, shoulder(y, lo, x / hw), lift]);
    }
    wall(1);
    return pts.map(([x, y, l]) => [x, noseRoll(y, z), l, z - sweep(x, z)]);
  }

  // body-space height of the skin's top at (x, z) — used to seat mirrors, the roof scoop and the cabin
  function surfaceY(x, z) {
    const { hw, lo } = edges(z);
    return noseRoll(shoulder(crown(x, z)[0], lo, x / hw), z);
  }

  let geo = null;
  function skin() {
    if (geo) return geo;
    // stations every 2 cm, a pair hugging each arch edge so the openings get crisp sides, more on the nose radius
    const zs = [];
    for (let z = ZR; z < ZF; z += 0.02) zs.push(z);
    zs.push(ZF, ZF - 0.004, ZF - 0.01, ZF - 0.03, ZF - 0.05, ZF - 0.07);
    for (const [zc, r] of ARCHES) for (const s of [-1, 1]) zs.push(zc + s * (r - 0.0015), zc + s * (r + 0.0015));
    zs.sort((a, b) => a - b);
    const P = 2 * NW + NU + 1, pos = [], lift = [], idx = [], glassIdx = [];
    const rings = zs.map(z => section(z));
    rings.forEach(ring => ring.forEach(([x, y, l, z]) => { pos.push(x, y, z); lift.push(l); }));
    // triangles that can hold glass: the canopy, and the nose corners where the headlight lenses sit
    const glassy = k => (lift[k] > -0.03 && pos[3 * k + 2] > -0.5) ||
      (pos[3 * k + 2] > 2.2 && Math.abs(pos[3 * k]) > 0.42 && pos[3 * k + 1] > 0.24 && pos[3 * k + 1] < 0.5);
    for (let i = 0; i < zs.length - 1; i++) {
      for (let j = 0; j < P - 1; j++) {
        const a = i * P + j, b = a + P;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
        if ([a, b, a + 1, b + 1].some(glassy)) glassIdx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('zone', new THREE.Float32BufferAttribute(lift, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    const glass = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'zone']) glass.setAttribute(k, g.attributes[k]);
    glass.setIndex(glassIdx);
    // flat caps on the nose and tail sections
    const caps = [rings[rings.length - 1], rings[0]].map((ring, i) => {
      const dir = i === 0 ? 1 : -1;
      const tris = THREE.ShapeUtils.triangulateShape(ring.map(([x, y]) => new THREE.Vector2(x, y)), []);
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', new THREE.Float32BufferAttribute(ring.flatMap(([x, y, , z]) => [x, y, z]), 3));
      cg.setAttribute('zone', new THREE.Float32BufferAttribute(ring.map(() => -1), 1));
      cg.setIndex(tris.flatMap(t => {
        const [a, b, c] = t, ab = [ring[b][0] - ring[a][0], ring[b][1] - ring[a][1]], ac = [ring[c][0] - ring[a][0], ring[c][1] - ring[a][1]];
        return (ab[0] * ac[1] - ab[1] * ac[0]) * dir > 0 ? [a, b, c] : [a, c, b];
      }));
      cg.computeVertexNormals();
      return cg;
    });
    geo = { body: g, glass, caps };
    return geo;
  }

  return { ZF, ZR, WB, R, ARCHES, surfaceY, skin };
})();

// Body-space masks shared by the paint, the glass and the shadow caster
const HC_MASK_GLSL = /* glsl */`
  // headlight: a teardrop wrapping round each nose corner; returns (inside, t along the lamp, v across it)
  vec3 hcHead(vec3 p, vec3 n) {
    float ax = abs(p.x);
    float u = ax + max(0.0, ${HC_BODY.ZF.toFixed(3)} - 0.11 * ax * ax - p.z);   // round the corner: front face, then the flank
    float t = (u - 0.44) / 0.7;
    if (t <= 0.0 || t >= 1.0 || p.z < 2.2 || n.y > 0.55) return vec3(0.0);
    float hh = 0.062 * pow(sin(3.14159 * pow(t, 0.75)), 0.4);
    float v = (p.y - 0.275 - 0.04 * t) / max(hh, 1e-3);
    return vec3(step(abs(v), 1.0), t, v);
  }
  // windscreen and side windows (1), headlight lenses (2), anything else (0)
  float hcGlass(vec3 p, vec3 n, float zone) {
    float ax = abs(p.x);
    if (zone > 0.006) {
      if (p.z > 1.07 && ax < 0.36 + 0.26 * (p.z - 1.0)) return 1.0;                       // windscreen, inside the A-pillars
      vec2 w = vec2((p.z - 0.445) / 0.285, (p.y - 0.832) / 0.112);                        // side window
      if (ax > 0.2 && pow(abs(w.x), 4.0) + pow(abs(w.y), 4.0) < 1.0) return 1.0;
    }
    return hcHead(p, n).x > 0.0 ? 2.0 : 0.0;
  }
  // black ceramic frit round the clear glass
  float hcFrit(vec3 p, float zone) {
    float ax = abs(p.x);
    if (p.z > 1.06) {
      float f = 1.0 - smoothstep(0.0, 0.028, 0.36 + 0.26 * (p.z - 1.0) - ax);
      f = max(f, 1.0 - smoothstep(0.0, 0.035, p.z - 1.07));
      return max(f, 1.0 - smoothstep(0.006, 0.035, zone));
    }
    vec2 w = vec2((p.z - 0.445) / 0.285, (p.y - 0.832) / 0.112);
    return smoothstep(0.72, 0.9, pow(abs(w.x), 4.0) + pow(abs(w.y), 4.0));
  }
  // vent on top of each front fender, over the back of the tyre: 1 open, 2 trim, 3 louvre
  float hcVent(vec3 p, vec3 n) {
    float ax = abs(p.x);
    if (n.y < 0.35 || p.z < 1.05 || p.z > 1.68) return 0.0;
    vec2 q = vec2((p.z - 1.30) / 0.15, (ax - 0.758) / 0.1);
    if (pow(abs(q.x), 4.0) + pow(abs(q.y), 4.0) < 1.0) return 1.0;
    vec2 l = vec2((p.z - 1.555) / 0.06, (ax - 0.745) / 0.08);
    if (max(abs(l.x), abs(l.y)) < 1.0 && fract(p.z * 62.0) < 0.45) return 3.0;
    vec2 r = vec2((p.z - 1.39) / 0.27, (ax - 0.752) / 0.135);
    return pow(abs(r.x), 4.0) + pow(abs(r.y), 4.0) < 1.0 ? 2.0 : 0.0;
  }`;

// Body paint (Penske-style): white nose and fender pods with an accent pin-striped bonnet panel, accent tail sweeping
// forward up the flank with a white swoosh, accent roof, black lower body, side channel, glass surround and tail.
// The inside of the shell reads as bare carbon through the glass and the vents.
const HC_LIVERY_GLSL = HC_MASK_GLSL + /* glsl */`
  void livery(out vec3 col, out float rough, out float metal, out float coat) {
    vec3 p = vLp, n = normalize(vLn);
    float ax = abs(p.x);
    float vent = hcVent(p, n);
    if (hcGlass(p, n, vZone) == 1.0 || vent == 1.0) discard;
    if (!gl_FrontFacing) { col = vec3(0.022); rough = 0.75; metal = 0.1; coat = 0.0; return; }
    col = vec3(0.86, 0.87, 0.88); rough = 0.24; metal = 0.0; coat = 1.0;

    float zb = mix(0.4, 1.05, smoothstep(0.3, 0.74, p.y));                         // white -> accent split
    float acc = step(p.z, zb);
    float sw = 0.34 + 0.4 * smoothstep(0.2, -1.7, p.z);                             // white swoosh
    acc *= 1.0 - step(0.8, ax) * step(abs(p.y - sw), 0.028) * step(p.z, 0.3) * step(-2.0, p.z);
    float bw = 0.17 + 0.23 * smoothstep(1.45, 2.55, p.z);                           // pin-striped bonnet panel
    if (p.z > 1.45 && p.z < 2.6 && ax < bw && n.y > 0.55) acc = step(0.16, fract(p.x / bw * 5.5 + 0.08));
    if (vent == 2.0) acc = 1.0;
    col = mix(col, uAccent, acc);

    float blk = 1.0 - step(0.215, p.y);                                              // lower body
    blk = max(blk, step(-1.1, p.z) * step(p.z, 0.47) * step(0.6, ax) * step(abs(p.y - 0.4 - 0.07 * smoothstep(0.3, -1.0, p.z)), 0.17 - 0.06 * smoothstep(0.2, -1.0, p.z)));   // side channel
    blk = max(blk, step(0.4, n.z) * (1.0 - step(0.225, p.y)) * step(2.3, p.z));      // nose intake
    blk = max(blk, step(n.z, -0.55));                                                // tail
    if (vent == 3.0) blk = 1.0;                                                      // louvres
    if (vZone > 0.004 && p.z > -0.75) {                                              // canopy
      col = mix(vec3(0.86, 0.87, 0.88), uAccent, step(0.1, fract(ax * 15.0)));       // accent roof, white pin-lines
      float tz = (p.z - 0.3) / 0.72;
      bool surround = ax > 0.2 && abs(p.y - 0.82 - 0.02 * tz) < 0.14 * sqrt(max(0.0, 1.0 - tz * tz));
      if (surround || p.z > 0.9) blk = 1.0;                                          // glass surround, visor band, A-pillars
    }
    if (blk > 0.5) { col = vec3(0.012); rough = 0.4; coat = 0.6; }

    vec3 hd = hcHead(p, n);                                                             // headlight housings and LEDs
    if (hd.x > 0.0) {
      col = vec3(0.025); rough = 0.12; metal = 0.9; coat = 1.0;
      float drl = step(abs(hd.z - 0.55), 0.12) * step(0.05, hd.y) * step(hd.y, 0.93);
      vec2 c4 = vec2(abs(hd.y - 0.13) - 0.045, abs(hd.z + 0.25) - 0.22);                // four-point cluster
      float dots = step(abs(c4.x), 0.022) * step(abs(c4.y), 0.13);
      lvEmit = vec3(1.0, 0.96, 0.88) * 3.5 * (drl + dots);
    }
  }`;

function hypercarPaint(accent) {
  return proceduralPaint(HC_LIVERY_GLSL, { uAccent: new THREE.Color(accent) }, { zone: true, side: THREE.DoubleSide });
}

// Glass on the skin itself (windscreen, side windows, headlight lenses): a thin tinted dielectric. The physical BRDF
// gives the Fresnel-weighted sky and sun reflection; the blend adds it on top of the cabin seen through the pane,
// which is only dimmed by the tint, so reflections stay at full strength the way they do on real glass.
function hypercarGlass() {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0x1a2328, roughness: 0.03, metalness: 0, ior: 1.52, side: THREE.DoubleSide,
    envMap: scene.environment, envMapIntensity: 2.2,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4
  });
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float zone;\nvarying vec3 vLp;\nvarying vec3 vLn;\nvarying float vZone;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLp = position; vLn = normal; vZone = zone;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLp;\nvarying vec3 vLn;\nvarying float vZone;\n${HC_MASK_GLSL}`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
        float glassKind = hcGlass(vLp, normalize(vLn), vZone);
        if (glassKind < 0.5) discard;
        float frit = glassKind > 1.5 ? 0.0 : hcFrit(vLp, vZone);
        vec4 diffuseColor = vec4( mix(diffuse, vec3(0.004), frit), opacity );`)
      .replace('#include <opaque_fragment>', `
        float fres = pow(1.0 - clamp(abs(dot(normal, geometryViewDir)), 0.0, 1.0), 5.0);
        float tint = glassKind > 1.5 ? 0.06 : (vLp.z > 1.06 ? 0.14 : 0.24);          // windscreen clearer than the side glass
        gl_FragColor = vec4(outgoingLight, mix(mix(tint, 1.0, fres), 1.0, frit));`);
  };
  m.customProgramCacheKey = () => 'hc-glass';
  return m;
}

// Shadow caster for the skin: sunlight falls through the glass and the vents into the cabin and the wheel wells
function hypercarShadow() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float zone;\nvarying vec3 vLp;\nvarying vec3 vLn;\nvarying float vZone;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLp = position; vLn = normal; vZone = zone;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLp;\nvarying vec3 vLn;\nvarying float vZone;\n${HC_MASK_GLSL}`)
      .replace('void main() {', 'void main() {\n  if (hcGlass(vLp, normalize(vLn), vZone) == 1.0 || hcVent(vLp, normalize(vLn)) == 1.0) discard;');
  };
  m.customProgramCacheKey = () => 'hc-shadow';
  return m;
}

// Wing / fin profile in the side (z, y) plane, extruded across x
function sideExtrude(pts, thick, x = 0) {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false });
  return g.rotateY(-Math.PI / 2).translate(x + thick / 2, 0, 0);   // shape x -> +z, extrusion -> -x
}
// Inverted (downforce) aerofoil: leading edge at +z, span along x
function aerofoil(chord, thick, span, camber = 0.05) {
  const top = [], bot = [];
  for (let i = 0; i <= 18; i++) {
    const s = (1 - Math.cos(i / 18 * Math.PI)) / 2;
    const t = 5 * thick * (0.2969 * Math.sqrt(s) - 0.126 * s - 0.3516 * s * s + 0.2843 * s ** 3 - 0.1036 * s ** 4);
    const c = -camber * chord * 4 * s * (1 - s), z = chord * (0.5 - s);
    top.push([z, c + t * chord]); bot.push([z, c - t * chord]);
  }
  const g = sideExtrude([...top, ...bot.reverse().slice(1, -1)], span);
  return g;
}

// Race-number plate: lit digits on black
function numberPlate(n, w, h) {
  const mat = new THREE.MeshStandardMaterial({
    map: boardTexture(String(n), '#0a0a0c', '#ffffff', 256), roughness: 0.4,
    emissive: 0xffffff, emissiveIntensity: 0.6
  });
  mat.emissiveMap = mat.map;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

function createHypercar(accent, number) {
  const car = new THREE.Group();
  const { ZF, ZR, WB, R, ARCHES, surfaceY } = HC_BODY;
  const paint = hypercarPaint(accent);
  const black = new THREE.MeshPhysicalMaterial({ color: 0x0b0b0d, roughness: 0.5, metalness: 0.2, clearcoat: 0.35, clearcoatRoughness: 0.3 });
  const white = new THREE.MeshPhysicalMaterial({ color: 0xdbdde0, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.05 });
  const carbon = MAT.carbon;
  const mirrorGlass = new THREE.MeshStandardMaterial({ color: 0xb4bcc6, metalness: 1, roughness: 0.03 });

  // skin + caps, then the glass laid on the same surface (it only draws where the masks say glass)
  const { body, glass: glassGeo, caps } = HC_BODY.skin();
  const shell = addPart(car, body, paint);
  shell.customDepthMaterial = hypercarShadow();
  for (const c of caps) addPart(car, c, paint);
  const glass = hypercarGlass();
  for (const g of [glassGeo, caps[0]]) {
    const pane = addPart(car, g, glass);
    pane.castShadow = false;
    pane.renderOrder = 1;
  }

  // wheel-well liners seen through the arches; the front ones leave the top-rear open under the fender vents
  const linerMat = black.clone(); linerMat.side = THREE.DoubleSide;
  for (const [z, r] of ARCHES) {
    const liner = new THREE.CylinderGeometry(r - 0.012, r - 0.012, 0.36, 28, 1, true, -0.35, z > 0 ? Math.PI / 2 + 0.3 : Math.PI + 0.7).rotateZ(Math.PI / 2);
    for (const sx of [-1, 1]) addPart(car, liner, linerMat, sx * 0.8, R, z);
  }

  // floor, side planks, splitter following the curved nose, diffuser with strakes
  addPart(car, new THREE.BoxGeometry(1.34, 0.03, 4.3), carbon, 0, 0.085, -0.05);
  for (const sx of [-1, 1]) addPart(car, new THREE.BoxGeometry(0.3, 0.03, 2.3), carbon, sx * 0.82, 0.085, 0);
  const sp = [];
  for (let i = 0; i <= 24; i++) { const x = -0.97 + 1.94 * i / 24; sp.push(new THREE.Vector2(x, ZF + 0.025 - 0.11 * x * x)); }
  sp.push(new THREE.Vector2(0.9, 2.0), new THREE.Vector2(-0.9, 2.0));
  addPart(car, new THREE.ExtrudeGeometry(new THREE.Shape(sp), { depth: 0.025, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 0.075, 0), carbon);
  const ramp = Math.atan2(0.26, 0.62);
  addPart(car, new THREE.BoxGeometry(1.46, 0.02, 0.67), black, 0, 0.205, ZR + 0.3, ramp);
  for (let k = -3; k <= 3; k++) addPart(car, sideExtrude([[ZR + 0.62, 0.08], [ZR, 0.08], [ZR, 0.33]], 0.012, k * 0.21), black);
  addPart(car, new THREE.BoxGeometry(0.34, 0.18, 0.25), black, 0, 0.38, ZR + 0.06);              // crash structure
  addPart(car, new THREE.BoxGeometry(0.14, 0.05, 0.02), MAT.tail, 0, 0.42, ZR - 0.075);          // rain light
  addPart(car, new THREE.BoxGeometry(1.72, 0.026, 0.02), MAT.tail, 0, 0.585, ZR - 0.004);         // full-width LED tail bar

  // mirrors on stalks rising from the inside of the fender pods, beside the windscreen
  for (const sx of [-1, 1]) {
    const x = sx * 0.7, z = 1.02, y = Math.max(0.8, surfaceY(x, z) + 0.1);
    const pod = addPart(car, new THREE.SphereGeometry(1, 20, 12), black, x, y, z);
    pod.scale.set(0.115, 0.048, 0.07);
    addPart(car, new THREE.PlaneGeometry(0.2, 0.075), mirrorGlass, x, y, z - 0.071, 0, Math.PI);
    addPart(car, new THREE.BoxGeometry(0.014, y - surfaceY(x - sx * 0.04, z + 0.02) + 0.01, 0.05), black,
      x - sx * 0.04, (y + surfaceY(x - sx * 0.04, z + 0.02)) / 2, z + 0.02);
  }

  // roof scoop (mouth at the back of the roof), radio antenna
  const scoop = addPart(car, taperedBox(0.18, 0.012, 0.2, 0.045, 0.55), black, 0, surfaceY(0, -0.14) - 0.012, -0.14);
  scoop.rotation.x = -0.19;
  strut(car, new THREE.Vector3(0, surfaceY(0, 0.54), 0.54), new THREE.Vector3(0, surfaceY(0, 0.54) + 0.26, 0.5), 0.004, black);

  // shark fin from the engine cover to the wing, race number on both faces, ID light on top
  addPart(car, sideExtrude([[-0.52, 0.95], [-1.08, 1.115], [-2.06, 1.115], [-2.13, 1.07], [-2.13, 0.62], [-1.2, 0.72], [-0.6, 0.9]], 0.024), white);
  const finNum = new THREE.MeshStandardMaterial({ map: boardTexture(String(number), 'rgba(0,0,0,0)', '#111111', 256), transparent: true, alphaTest: 0.4, roughness: 0.4 });
  for (const sx of [-1, 1]) addPart(car, new THREE.PlaneGeometry(0.5, 0.25), finNum, sx * 0.0135, 0.96, -1.6, 0, sx * Math.PI / 2).castShadow = false;
  addPart(car, new THREE.BoxGeometry(0.05, 0.13, 0.32), black, 0, 1.17, -1.94);
  addPart(car, new THREE.BoxGeometry(0.05, 0.1, 0.01), MAT.tail, 0, 1.17, -2.105);

  // rear wing hung from the fin, between tall endplates that run down to the rear corners
  addPart(car, aerofoil(0.42, 0.11, 1.94), black, 0, 1.03, -2.18, 0.08);
  addPart(car, aerofoil(0.2, 0.09, 1.94, 0.03), black, 0, 1.085, -2.33, 0.5);
  for (const sx of [-1, 1]) {
    addPart(car, sideExtrude([[-2.06, 1.1], [-2.43, 1.1], [-2.43, 0.4], [-2.3, 0.3], [-2.15, 0.38], [-2.1, 0.7], [-2.06, 0.8]], 0.018, sx * 0.976), black);
  }

  // race number on the panel behind each front wheel
  for (const sx of [-1, 1]) {
    const plate = numberPlate(number, 0.26, 0.2);
    plate.position.set(sx * 0.991, 0.37, 0.8);
    plate.rotation.y = sx * Math.PI / 2;
    car.add(plate);
  }

  // cabin: carbon tub up to the sills, bulkhead shaped to the canopy, dash, wheel and the driver (right-hand drive)
  const cabin = new THREE.Group();
  car.add(cabin);
  const dx = -0.17;
  addPart(cabin, new THREE.BoxGeometry(0.92, 0.46, 1.5), carbon, 0, 0.33, 0.55);
  const bulk = [];
  for (let i = 0; i <= 20; i++) { const x = -0.46 + 0.92 * i / 20; bulk.push(new THREE.Vector2(x, Math.max(0.6, surfaceY(x, 0.1) - 0.03))); }
  bulk.push(new THREE.Vector2(0.46, 0.55), new THREE.Vector2(-0.46, 0.55));
  addPart(cabin, new THREE.ExtrudeGeometry(new THREE.Shape(bulk), { depth: 0.03, bevelEnabled: false }), carbon, 0, 0, 0.07);
  for (const s of [-1, 1]) addPart(cabin, new THREE.BoxGeometry(0.06, 0.24, 0.2), carbon, dx + s * 0.16, 0.84, 0.2);   // headrest wings
  const dash = addPart(cabin, new THREE.BoxGeometry(0.84, 0.03, 0.4), carbon, 0, 0.62, 1.05);
  dash.rotation.x = 0.25;
  const screenMat = new THREE.MeshStandardMaterial({ color: 0x050607, emissive: 0x3d8bff, emissiveIntensity: 0.5, roughness: 0.3 });
  addPart(cabin, new THREE.BoxGeometry(0.22, 0.12, 0.01), screenMat, dx, 0.69, 0.93, -0.5);
  const wheel = new THREE.Group();
  wheel.position.set(dx, 0.735, 0.74);
  wheel.rotation.x = -0.35;
  cabin.add(wheel);
  addPart(wheel, new THREE.BoxGeometry(0.27, 0.15, 0.03), carbon);
  for (const s of [-1, 1]) addPart(wheel, new THREE.CylinderGeometry(0.022, 0.022, 0.17, 10), black, s * 0.135, 0, 0);
  addPart(wheel, new THREE.BoxGeometry(0.11, 0.055, 0.005), screenMat, 0, 0.02, -0.018);
  strut(cabin, new THREE.Vector3(dx, 0.72, 0.76), new THREE.Vector3(dx, 0.64, 1.0), 0.02, carbon);
  const suit = new THREE.MeshStandardMaterial({ color: 0x1d2230, roughness: 0.8 });
  const helmet = new THREE.MeshPhysicalMaterial({ color: accent, roughness: 0.25, clearcoat: 1 });
  addPart(cabin, new THREE.BoxGeometry(0.42, 0.14, 0.26), suit, dx, 0.64, 0.31);                    // shoulders + HANS
  addPart(cabin, new THREE.SphereGeometry(0.125, 24, 16), helmet, dx, 0.86, 0.33);
  addPart(cabin, new THREE.SphereGeometry(0.128, 24, 8, Math.PI / 2 - 0.9, 1.8, 1.3, 0.5), MAT.glass, dx, 0.86, 0.33);   // visor
  for (const s of [-1, 1]) {
    strut(cabin, new THREE.Vector3(dx + s * 0.19, 0.66, 0.36), new THREE.Vector3(dx + s * 0.15, 0.64, 0.58), 0.042, suit);
    strut(cabin, new THREE.Vector3(dx + s * 0.15, 0.64, 0.58), new THREE.Vector3(dx + s * 0.135, 0.72, 0.73), 0.036, suit);
  }

  // wheels: black ten-spoke 18" rims, wider rears
  const style = { rim: MAT.rimDark, spoke: MAT.spokeDark, spokes: 5 };
  const wheels = [];
  for (const [z, w] of [[WB, 0.29], [-WB, 0.34]]) {
    for (const sx of [-1, 1]) {
      const wh = createWheel(R, w, 0x7d838b, style);
      wh.group.position.set(sx * (0.98 - w / 2), R, z);
      car.add(wh.group);
      wheels.push(wh);
    }
  }

  car.userData = {
    wheels,
    dustPoints: [new THREE.Vector3(-0.85, 0.12, -2.2), new THREE.Vector3(0.85, 0.12, -2.2)],
    vortexPoints: [new THREE.Vector3(-0.976, 1.1, -2.43), new THREE.Vector3(0.976, 1.1, -2.43)],
    onboard: new THREE.Vector3(0, 1.125, 0.62)   // roof cam ahead of the antenna: bonnet, fender vents and mirrors in view
  };
  return splitBody(car);
}

/* =====================================================================
   8. PARTICLE TRAILS (dust + wing-tip air wake)
   ===================================================================== */
class ParticleTrail {
  constructor(count, color, opacity) {
    this.count = count;
    this.head = 0;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count).fill(1);
    this.size0 = new Float32Array(count);
    this.alpha = new Float32Array(count);
    this.size = new Float32Array(count);
    this.opacity = opacity;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uScale: { value: window.innerHeight * 0.5 } },
      vertexShader: /* glsl */`
        attribute float aAlpha;
        attribute float aSize;
        uniform float uScale;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(-mv.z, 0.1);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          gl_FragColor = vec4(uColor, smoothstep(0.5, 0.0, d) * vAlpha);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
  }
  emit(p, v, life, size) {
    const i = this.head, j = i * 3;
    this.head = (this.head + 1) % this.count;
    this.pos[j] = p.x; this.pos[j + 1] = p.y; this.pos[j + 2] = p.z;
    this.vel[j] = v.x; this.vel[j + 1] = v.y; this.vel[j + 2] = v.z;
    this.life[i] = this.maxLife[i] = life;
    this.size0[i] = size;
  }
  update(dt) {
    const drag = Math.exp(-2.2 * dt);
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; this.size[i] = 0; continue; }
      this.life[i] -= dt;
      const j = i * 3, k = Math.max(0, this.life[i] / this.maxLife[i]);
      this.vel[j] *= drag; this.vel[j + 1] = this.vel[j + 1] * drag + 0.5 * dt; this.vel[j + 2] *= drag;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      this.alpha[i] = this.opacity * k * Math.min(1, (1 - k) * 8);
      this.size[i] = this.size0[i] * (1 + (1 - k) * 2.5);
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.aAlpha.needsUpdate = a.aSize.needsUpdate = true;
  }
}
const dustTrail = new ParticleTrail(6400, 0xc9ac86, 0.45);   // sized for four cars
const wakeTrail = new ParticleTrail(3200, 0xf4f1ea, 0.55);
scene.add(dustTrail.points, wakeTrail.points);

// Emits along the path travelled since last frame so trails stay continuous at speed
function emitFromCar(car, frame, speed, dt) {
  const ud = car.userData;
  ud.prev ??= {};
  const tmp = new THREE.Vector3(), v = new THREE.Vector3();
  const sets = [
    { pts: ud.dustPoints, trail: dustTrail, rate: 110, key: 'd' },
    { pts: ud.vortexPoints, trail: wakeTrail, rate: 160, key: 'v' }
  ];
  for (const { pts, trail, rate, key } of sets) {
    pts.forEach((lp, idx) => {
      const id = key + idx;
      const now = car.localToWorld(tmp.copy(lp)).clone();
      const prev = ud.prev[id] ?? now;
      ud.prev[id] = now;
      ud.acc ??= {};
      ud.acc[id] = (ud.acc[id] ?? 0) + rate * dt * (0.4 + speed / 70);
      const n = Math.floor(ud.acc[id]);
      ud.acc[id] -= n;
      for (let k = 0; k < n; k++) {
        const p = prev.clone().lerp(now, (k + rand()) / n);
        if (key === 'd') {
          v.copy(frame.t).multiplyScalar(-speed * 0.12)
            .addScaledVector(frame.x, (rand() - 0.5) * 3)
            .addScaledVector(UP, 0.4 + rand() * 1.4);
          trail.emit(p, v, 0.9 + rand() * 0.9, 0.5 + rand() * 0.7);
        } else {
          v.copy(frame.t).multiplyScalar(-speed * 0.04).addScaledVector(UP, rand() * 0.3);
          trail.emit(p, v, 0.35 + rand() * 0.25, 0.14 + rand() * 0.08);
        }
      }
    });
  }
}

/* =====================================================================
   9. RACE PHYSICS (point mass on a friction circle)
   ===================================================================== */
const G = 9.81, DS = TRACK_LEN / N;
const TRACTION = 0.65;   // share of the tyre grip the driven rear axle can put down
const LAT_LIM = TRACK_HALF_W - 1.3;   // how far a car's centre may go from the centreline (outer wheels on the kerb)
const LOAD_MAX = 3.5 * G;             // tyres saturate here, however hard a dip squeezes the car
const wrap = i => ((i % N) + N) % N;
const clamp = THREE.MathUtils.clamp;

// Catmull-Rom through four evenly spaced values, t in [0, 1] between b and c
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

// Racing line: lateral offset from the centreline at every sample. A coarse chain of points (one per 10 samples,
// each free to slide across the road) is relaxed until it bends as little as possible -> outside-inside-outside.
const lineLat = (() => {
  const STEP = 10, M = N / STEP, o = new Float64Array(M);
  const at = c => { c = (c % M + M) % M; const s = samples[c * STEP]; return [s.p.x + s.x.x * o[c], s.p.z + s.x.z * o[c]]; };
  for (let sweep = 0; sweep < 4000; sweep++) {
    for (let c = 0; c < M; c++) {
      const s = samples[c * STEP], a = at(c - 2), b = at(c - 1), d = at(c + 1), e = at(c + 2);
      // the spot that minimises bending given the four neighbours, projected onto this point's lateral axis
      const tx = (4 * (b[0] + d[0]) - a[0] - e[0]) / 6 - s.p.x, tz = (4 * (b[1] + d[1]) - a[1] - e[1]) / 6 - s.p.z;
      o[c] = clamp(tx * s.x.x + tz * s.x.z, -LAT_LIM, LAT_LIM);
    }
  }
  // Catmull-Rom between the coarse points so the line has no kinks
  const oc = c => o[(c % M + M) % M];
  let line = Array.from({ length: N }, (_, i) => {
    const c = Math.floor(i / STEP);
    return clamp(cr(oc(c - 1), oc(c), oc(c + 1), oc(c + 2), (i % STEP) / STEP), -LAT_LIM, LAT_LIM);
  });
  // The clamp leaves a kink where the line meets the kerb at an angle (a yaw jolt); averaging rounds it, inside the limits
  for (let pass = 0; pass < 2; pass++) {
    line = line.map((_, i) => { let s = 0; for (let j = -8; j <= 8; j++) s += line[wrap(i + j)]; return s / 17; });
  }
  return line;
})();
// Per-sample value interpolated at a distance, so limits and slopes ramp instead of stepping every sample
const interp = (arr, d) => {
  const f = (((d % TRACK_LEN) + TRACK_LEN) % TRACK_LEN) / DS, i = Math.floor(f) % N;
  return lerp(arr[i], arr[(i + 1) % N], f - Math.floor(f));
};
// Cubic, not linear: a polyline offset would kink the car's heading at every sample (visible in slow corners)
const lineAt = d => {
  const f = (((d % TRACK_LEN) + TRACK_LEN) % TRACK_LEN) / DS, i = Math.floor(f) % N;
  return cr(lineLat[wrap(i - 1)], lineLat[i], lineLat[wrap(i + 1)], lineLat[wrap(i + 2)], f - Math.floor(f));
};
const sampleIndex = d => Math.floor((((d % TRACK_LEN) + TRACK_LEN) % TRACK_LEN) / DS) % N;

// Geometry of the racing line per sample
const linePts = Array.from(lineLat, (o, i) => samples[i].p.clone().addScaledVector(samples[i].x, o));
const segLen = linePts.map((p, i) => p.distanceTo(linePts[(i + 1) % N]));   // true length of the step to the next sample
const heading = linePts.map((_, i) => {
  const a = linePts[wrap(i - 1)], b = linePts[wrap(i + 1)];
  return Math.atan2(b.x - a.x, b.z - a.z);
});
// Signed horizontal curvature (1/m); + = left-hander (toward +x)
const kappa = heading.map((_, i) => {
  const d = heading[wrap(i + 4)] - heading[wrap(i - 4)];
  let len = 0;
  for (let j = -4; j < 4; j++) len += segLen[wrap(i + j)];
  return Math.atan2(Math.sin(d), Math.cos(d)) / len;
});
// Vertical curvature (1/m): + in a dip (compression), - over a crest (the car goes light)
const kappaV = heading.map((_, i) => (Math.asin(samples[wrap(i + 4)].t.y) - Math.asin(samples[wrap(i - 4)].t.y)) / (8 * DS));
const gNormal = heading.map((_, i) => G * Math.hypot(samples[i].t.x, samples[i].t.z));   // gravity pressing onto a sloped road
const slope = heading.map((_, i) => samples[i].t.y);

// Per-kg car model. mu: tyre friction; aero: downforce per v^2; power: W/kg; drag: a = drag v^2; soft: suspension travel
// drsDrag / drsAero: F1 DRS multipliers when the rear-wing flap opens inside a DRS activation zone
const OW = { mu: 1.75, aero: 0.0035, power: 700, drag: 0.0010, soft: 1, drsDrag: 0.76, drsAero: 0.88 };
const HC = { mu: 1.55, aero: 0.0024, power: 520, drag: 0.0006, soft: 1.6 };

// Normal force per kg: gravity + downforce + the road pushing up in a dip / falling away over a crest
const load = (c, v, gN, kV) => clamp(gN + (c.aero + kV) * v * v, 0, LOAD_MAX);
// Fastest a corner can be taken: mu * load(v) = v^2 * curvature
const cornerSpeed = (c, k, gN, kV) => {
  const d = Math.abs(k) - c.mu * (c.aero + kV);
  return Math.min(d > 1e-5 ? Math.sqrt(c.mu * gN / d) : Infinity, Math.sqrt(c.mu * LOAD_MAX / Math.abs(k)));
};
// Highest speed at every sample (on the racing line) from which the car can still brake for what lies ahead
function speedProfile(c) {
  const vTop = Math.cbrt(c.power / (c.drag * (c.drsDrag ? c.drsDrag * 0.8 : 1)));   // room for DRS + slipstream on straights
  const v = kappa.map((k, i) => Math.min(vTop, cornerSpeed(c, k, gNormal[i], kappaV[i])));
  for (let n = 2 * N; n-- > 0;) {                               // backwards, two laps so it wraps the loop
    const i = n % N, j = (i + 1) % N, vj = v[j], lat = vj * vj * Math.abs(kappa[j]);
    // grip left for braking after cornering, helped by drag and by gravity when climbing (DRS closed under braking)
    const brake = Math.sqrt(Math.max(0, (c.mu * load(c, vj, gNormal[j], kappaV[j])) ** 2 - lat * lat)) + c.drag * vj * vj + G * slope[j];
    v[i] = Math.min(v[i], Math.sqrt(vj * vj + 2 * Math.max(0, brake) * segLen[i]));
  }
  return v;
}

const racers = [
  { name: 'W10-Style F1 #44',      css: '#9aa0a6,#00d2be', car: createOpenWheelCar(44, 0x111111), spec: OW, engine: 'f1' },
  { name: 'W10-Style F1 #77',      css: '#9aa0a6,#ffd400', car: createOpenWheelCar(77, 0xffd400), spec: { ...OW, mu: OW.mu * 0.97 }, engine: 'f1' },
  { name: 'LMDh Hypercar #7',      css: '#f2f2f2,#d5001c', car: createHypercar(0xd5001c, 7), spec: HC, engine: 'hc' },
  { name: 'LMDh Hypercar #8',      css: '#f2f2f2,#0e7a4a', car: createHypercar(0x0e7a4a, 8), spec: { ...HC, mu: HC.mu * 0.97 }, engine: 'hc' }
];
let target = racers[0];   // the car the chase / onboard / orbit cameras follow
const carsEl = document.querySelector('.cars');
for (const r of racers) {
  scene.add(r.car);
  r.vmax = speedProfile(r.spec);
  console.assert(r.vmax.every(v => v > 0 && Number.isFinite(v)), 'bad speed profile', r.name);
  r.row = carsEl.appendChild(document.createElement('button'));
  r.row.className = 'car';
  r.row.innerHTML = `<i style="background:linear-gradient(90deg,${r.css})"></i><b>${r.name}</b><span></span>`;
  r.el = r.row.lastChild;
  r.row.addEventListener('click', () => { target = r; setMode(cameraMode); });
}

const state = { raceT: 0, paused: false, speedFactor: 1 };
const GO = 5.3;   // lights: one every 0.7 s from t = 1, all out at GO

// Signed distance along the track from r to o, wrapped to +-half a lap (+ = o is ahead)
const gapTo = (r, o) => ((o.dist - r.dist) % TRACK_LEN + 1.5 * TRACK_LEN) % TRACK_LEN - TRACK_LEN / 2;

function stepPhysics(dt) {
  state.raceT += dt;
  for (const r of racers) {
    if (state.raceT < r.launch) continue;              // still on the grid waiting for the lights
    const c = r.spec, v = r.speed, d = r.dist, lat0 = r.lat;
    const k = interp(kappa, d), gN = interp(gNormal, d), kV = interp(kappaV, d);

    // --- traffic: slipstream, don't hit the car in front, pick a side to pass
    let cap = Infinity, draft = false, near = null, ng = Infinity;
    for (const o of racers) {
      if (o === r) continue;
      const g = gapTo(r, o), dl = Math.abs(o.lat - r.lat);
      if (g > 0 && g < 40 && dl < 1.5) draft = true;
      if (g > 0 && g < 30 && dl < 2.3) cap = Math.min(cap, o.speed + (g - 6) * 1.2);
      if (g > -7.5 && g < ng) { ng = g; near = o; }      // nearest car ahead or alongside
    }
    let want = lineAt(r.dist), rate = 2.5;               // default: the racing line
    if (near && (ng < 8 || (ng < 24 && v > near.speed + 0.3))) {   // alongside, or closing in
      const dl = r.lat - near.lat, committed = Math.abs(dl) > 1;
      let side = Math.sign(committed ? dl : kappa[sampleIndex(r.dist + 60)]) || 1;   // undecided: go for the inside of the next corner
      if (!committed && Math.abs(near.lat + side * 2.9) > LAT_LIM) side = -side;     // no room there
      want = clamp(near.lat + side * 2.9, -LAT_LIM, LAT_LIM);
      rate = 5;                                          // react faster than the racing line drifts
    }
    const move = (want - r.lat) * (1 - Math.exp(-rate * dt)), maxMove = 0.07 * v * dt;
    r.off += clamp(move, -maxMove, maxMove);             // offset from the racing line

    // --- longitudinal: whatever grip cornering leaves over drives the car, capped by engine power
    const off = Math.max(0.3, 1 - k * r.off);            // off-line: the inside is shorter but tighter
    r.curv = k / off;
    r.aLat = v * v * r.curv;

    // --- DRS: F1 rear-wing flap opens inside activation zones when accelerating in low-G conditions, closes on braking
    const vBrk = interp(r.vmax, d);
    const brakingAhead = v >= vBrk - 0.8 && interp(r.vmax, d + 10) < vBrk - 0.4;
    r.drs = Boolean(c.drsDrag) && state.raceT >= r.launch + 0.5 && inDrsZone(d)
            && v > 32 && Math.abs(r.aLat) < 12 && !brakingAhead && cap > v + 0.8;
    const aeroEff = r.drs ? c.aero * c.drsAero : c.aero;
    const dragEff = (draft ? 0.65 : 1) * (r.drs ? c.drsDrag : 1) * c.drag;

    r.load = clamp(gN + (aeroEff + kV) * v * v, 0, LOAD_MAX);
    const tyre = Math.sqrt(Math.max(0, (c.mu * r.load) ** 2 - r.aLat ** 2));
    const a = Math.min(TRACTION * tyre, c.power / Math.max(v, 5))
            - dragEff * v * v                            // slipstream + DRS cut aerodynamic drag
            - G * interp(slope, d);                      // gravity on the slope
    r.speed = Math.max(0, Math.min(v + a * dt, vBrk, cornerSpeed(c, r.curv, gN, kV), cap));
    r.aLong = (r.speed - v) / dt;
    r.dist += r.speed * dt / (interp(segLen, d) / DS * off);   // ground speed -> progress along the centreline
    r.lat = clamp(lineAt(r.dist) + r.off, -LAT_LIM, LAT_LIM);   // the line may swing toward the edge while the car is off it
    r.off = r.lat - lineAt(r.dist);
    r.latVel = (r.lat - lat0) / dt;
  }
  resolveCollisions();
}

// Cars are CAR_LEN x CAR_W boxes in (track distance, lateral) space. An overlap is undone along its shallower axis:
// mostly alongside -> both are pushed apart sideways (racing side by side); nose to tail -> the car behind is held
// back and can't go faster than the one ahead.
const CAR_LEN = 5.9, CAR_W = 2.3;   // F1 cars 5.70 x 2.00 m, hypercars 5.10 x 2.00 m with wings and wheels, plus a little air
function resolveCollisions() {
  for (let pass = 0; pass < 3; pass++) {               // repeat so a push into a third car gets resolved too
    for (let a = 0; a < racers.length; a++) {
      for (let b = a + 1; b < racers.length; b++) {
        let r = racers[a], o = racers[b], g = gapTo(r, o);
        if (g < 0) { [r, o] = [o, r]; g = -g; }        // r behind, o ahead
        const dl = o.lat - r.lat, ox = CAR_LEN - g, oy = CAR_W - Math.abs(dl);
        if (ox <= 0 || oy <= 0) continue;
        if (ox > oy) {
          const s = Math.sign(dl) || 1;
          // each takes half; whatever one can't take at the edge of the track the other takes
          const rLat = clamp(r.lat - s * oy / 2, -LAT_LIM, LAT_LIM);
          o.lat = clamp(o.lat + s * (oy - Math.abs(r.lat - rLat)), -LAT_LIM, LAT_LIM);
          r.lat = clamp(o.lat - s * CAR_W, -LAT_LIM, LAT_LIM);
          for (const c of [r, o]) c.off = c.lat - lineAt(c.dist);
        } else {
          r.dist -= ox;
          r.speed = Math.min(r.speed, o.speed);
        }
      }
    }
  }
}

// off = lateral offset from the racing line
function resetRacer(r, dist, off, speed, launch = 0) {
  Object.assign(r, { dist, off, speed, launch, lat: lineAt(dist) + off, latVel: 0, curv: 0, aLat: 0, aLong: 0, load: G, roll: 0, pitch: 0, heave: 0, drs: false, drsPos: 0 });
  r.car.userData.prev = {};   // or the particle trails would streak across the teleport
}

const focus = new THREE.Vector3();
const lastFocus = new THREE.Vector3();
function placeCars(dt) {
  const ease = 1 - Math.exp(-8 * dt);
  for (const r of racers) {
    const ud = r.car.userData, soft = r.spec.soft;
    r.frame = placeOnTrack(r.car, r.dist, r.lat);
    r.car.rotateY(Math.atan2(r.latVel, Math.max(r.speed, 5)));   // nose points where the car is really heading

    // sprung body: rolls out of the corner, dives under braking, squats under load and rises over crests.
    // The clamps keep wings and splitter just clear of the asphalt.
    r.roll += (clamp(0.0008 * soft * r.aLat, -0.045, 0.045) - r.roll) * ease;
    r.pitch += (clamp(-0.0004 * soft * r.aLong, -0.015, 0.015) - r.pitch) * ease;
    r.heave += (clamp(-0.0008 * soft * (r.load - G), -0.02, 0.04) - r.heave) * ease;
    // road buzz on top, growing with speed: this is what shakes the onboard camera (each car has its own phase)
    const buzz = Math.min(1, r.speed / 70), t = state.raceT * 2 * Math.PI + r.car.id;
    ud.body.rotation.set(r.pitch + 0.0035 * buzz * Math.sin(t * 11.3), 0, r.roll + 0.005 * buzz * Math.sin(t * 7.1));
    ud.body.position.y = r.heave + 0.004 * buzz * Math.sin(t * 15.7);
    // front wheels steer to the curvature of the path (bicycle model)
    const steer = Math.atan(ud.wheelbase * r.curv);
    for (const w of ud.wheels.slice(0, 2)) w.group.rotation.y += (steer - w.group.rotation.y) * ease;
    // F1 rear-wing DRS flap actuator (~0.18 s open/close), between the car's closed and open flap angles
    if (ud.drsFlap) {
      r.drsPos += ((r.drs ? 1 : 0) - r.drsPos) * (1 - Math.exp(-16 * (dt || 0.016)));
      ud.drsFlap.rotation.x = lerp(ud.drsClosed, ud.drsOpen, r.drsPos);
    }
    r.car.updateMatrixWorld();
    for (const w of r.car.userData.wheels) w.spin.rotation.x += (r.speed * dt) / w.r;
    if (dt > 0 && r.speed > 3) emitFromCar(r.car, r.frame, r.speed, dt);
  }
  focus.copy(target.car.position);
}

/* =====================================================================
   10. CAMERA MODES
   ===================================================================== */
let cameraMode = 'follow';
const FOV = { lowangle: 42, follow: 48, chase: 58, aerial: 48, onboard: 72 };
// camera looks down -Z, cars drive toward +Z: turn around, then tip 3 degrees down
const ONBOARD_ROT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.05, Math.PI, 0, 'YXZ'));

function setLowAngle() {
  // Iconic low-angle camera at the bottom of Eau Rouge looking straight up the Raidillon climb
  const s = samples[(iDip - 32 + N) % N];
  const p = s.p.clone().addScaledVector(s.x, -(TRACK_HALF_W + 2.5));
  camera.position.set(p.x, s.p.y + 0.65, p.z);
  const t = samples[(iDip + 185) % N].p;
  controls.target.set(t.x, t.y + 3.5, t.z);
}
function setFollow() {
  const f = target.frame;
  controls.target.copy(focus);
  camera.position.copy(focus).addScaledVector(f.t, -14).addScaledVector(f.x, 9).addScaledVector(UP, 4);
}
function setAerial() {
  controls.target.set(0, 45, 0);
  camera.position.set(-960, 1320, 1220);
}

const modeButtons = document.querySelectorAll('#controls [data-mode]');
function setMode(mode) {
  cameraMode = mode;
  modeButtons.forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  racers.forEach(r => r.row.classList.toggle('active', r === target));
  controls.enabled = mode !== 'chase' && mode !== 'onboard';
  focus.copy(target.car.position);
  if (mode === 'lowangle') setLowAngle();
  if (mode === 'follow') setFollow();
  if (mode === 'aerial') setAerial();
  if (mode === 'chase') camera.position.copy(focus).addScaledVector(target.frame.t, -11).addScaledVector(target.frame.y, 3.2);
  camera.fov = FOV[mode];
  camera.updateProjectionMatrix();
  lastFocus.copy(focus);
}
modeButtons.forEach(btn => btn.addEventListener('click', () => setMode(btn.dataset.mode)));

/* =====================================================================
   11. SCENES
   ===================================================================== */
function startRace() {
  state.raceT = 0;
  // reverse grid: slowest car on pole, so the quick ones have to overtake their way through
  [3, 2, 1, 0].forEach((ri, k) => {
    const s = GRID_SLOTS[k];
    resetRacer(racers[ri], s.dist, s.lat - lineAt(s.dist), 0, GO + 0.15 + rand() * 0.2);
  });
  target = racers[0];
  placeCars(0);
  setMode('follow');
}
function startOvertake() {
  state.raceT = GO;   // lights already out
  // F1 #44 sits in the tow of Hypercar #8 on the downhill run from La Source into Eau Rouge -> Raidillon
  const d = samples[iDip].dist - 180;
  resetRacer(racers[3], d, 0, 56);
  resetRacer(racers[0], d - 12, 0, 58);   // closes in on the dip and sweeps past up Raidillon
  resetRacer(racers[2], d - 180, 0, 62);
  resetRacer(racers[1], d - 230, 0, 62);
  target = racers[0];
  placeCars(0);
  setMode('chase');
}
document.getElementById('sceneStart').addEventListener('click', startRace);
document.getElementById('sceneOvertake').addEventListener('click', startOvertake);

/* =====================================================================
   12. SOUND (Web Audio: synthesised engines, positional, with Doppler)
   ===================================================================== */
// Every engine note is built live from its car's speed and throttle, so nothing is downloaded. Browsers only let
// audio start after a click or key press, so the context is created on the first gesture anywhere on the page.
// gears: top speed (m/s) in each gear at the rev limit
const ENGINES = {
  f1: { cyl: 6, idle: 4500, max: 12000, gears: [31, 41, 50, 58, 66, 74, 82, 92], drive: 2.4, bright: 6500, sub: 0.18, turbo: 0.035, level: 0.32 },
  hc: { cyl: 8, idle: 2600, max: 8800, gears: [26, 36, 46, 57, 68, 80, 96], drive: 3.2, bright: 3200, sub: 0.55, turbo: 0.015, level: 0.38 }
};
const sound = {
  ctx: null, voices: [], wind: null,
  volume: clamp(Number(localStorage.getItem('raceVolume') ?? 0.5), 0, 1),
  muted: localStorage.getItem('raceMuted') === '1'
};
// built here rather than in index.html, so a cached page can never be out of step with this script
document.getElementById('controls').insertAdjacentHTML('beforeend',
  '<span class="sep"></span><label title="Suara mulai setelah klik pertama di halaman">Volume ' +
  '<input id="volume" type="range" min="0" max="1" step="0.01"></label><button id="mute">Suara</button>');
const volumeEl = document.getElementById('volume'), muteBtn = document.getElementById('mute');
volumeEl.value = sound.volume;

// Slider is perceptual (gain = value^2); mute and pause fade rather than click
function applyVolume() {
  muteBtn.textContent = sound.muted ? 'Senyap' : 'Suara';
  muteBtn.classList.toggle('active', sound.muted);
  if (!sound.ctx) return;
  const t = sound.ctx.currentTime;
  sound.master.gain.setTargetAtTime(sound.muted ? 0 : sound.volume ** 2, t, 0.05);
  sound.pause.gain.setTargetAtTime(state.paused ? 0 : 1, t, 0.08);
}
volumeEl.addEventListener('input', () => { sound.volume = Number(volumeEl.value); localStorage.setItem('raceVolume', sound.volume); applyVolume(); });
muteBtn.addEventListener('click', () => { sound.muted = !sound.muted; localStorage.setItem('raceMuted', sound.muted ? '1' : '0'); applyVolume(); });

function noiseBuffer(ctx) {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

// One engine: two slightly detuned saws on the firing frequency + a sub-octave square, exhaust noise, all driven
// through a soft clipper and a throttle-controlled low-pass; a turbo whine on top; a panner places it on the car.
function createEngineVoice(ctx, out, noise, cfg) {
  const v = { cfg, gear: 1, rpm: cfg.idle, thr: 0, cut: 0, dist: null, dop: 1 };
  const osc = (type, gain, dest) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; g.gain.value = gain; o.connect(g).connect(dest); o.start();
    return o;
  };
  const mix = ctx.createGain();
  v.o1 = osc('sawtooth', 0.5, mix);
  v.o2 = osc('sawtooth', 0.32, mix);
  v.o3 = osc('square', cfg.sub, mix);
  const nz = ctx.createBufferSource();
  nz.buffer = noise; nz.loop = true; nz.start(0, Math.random() * 1.9);
  v.nBand = Object.assign(ctx.createBiquadFilter(), { type: 'bandpass' }); v.nBand.Q.value = 0.9;
  v.nGain = ctx.createGain(); v.nGain.gain.value = 0;
  nz.connect(v.nBand).connect(v.nGain).connect(mix);

  const shaper = ctx.createWaveShaper(), curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(cfg.drive * (i / 511.5 - 1)) / Math.tanh(cfg.drive);
  shaper.curve = curve;
  v.lp = Object.assign(ctx.createBiquadFilter(), { type: 'lowpass' }); v.lp.Q.value = 0.8;
  v.amp = ctx.createGain(); v.amp.gain.value = 0;
  v.panner = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 5, rolloffFactor: 1.3, maxDistance: 4000 });
  mix.connect(shaper).connect(v.lp).connect(v.amp).connect(v.panner).connect(out);
  v.turboGain = ctx.createGain(); v.turboGain.gain.value = 0;
  v.turbo = osc('sine', 1, v.turboGain);
  v.turboGain.connect(v.panner);
  return v;
}

function initSound() {
  if (sound.ctx) { if (sound.ctx.state === 'suspended' && !document.hidden) sound.ctx.resume(); return; }
  const ctx = sound.ctx = new AudioContext();
  // master volume -> limiter, so four engines at once never clip
  sound.master = ctx.createGain(); sound.master.gain.value = 0;
  const limiter = new DynamicsCompressorNode(ctx, { threshold: -18, knee: 12, ratio: 6, attack: 0.005, release: 0.25 });
  sound.master.connect(limiter).connect(ctx.destination);
  sound.pause = ctx.createGain();
  sound.pause.connect(sound.master);
  const noise = noiseBuffer(ctx);
  sound.voices = racers.map(r => createEngineVoice(ctx, sound.pause, noise, ENGINES[r.engine]));
  // cockpit wind for the onboard camera
  const wn = ctx.createBufferSource(); wn.buffer = noise; wn.loop = true; wn.start();
  const wf = Object.assign(ctx.createBiquadFilter(), { type: 'bandpass' }); wf.frequency.value = 650; wf.Q.value = 0.5;
  sound.wind = ctx.createGain(); sound.wind.gain.value = 0;
  wn.connect(wf).connect(sound.wind).connect(sound.pause);
  // recorded pass-by (relative path, so it also loads on GitHub Pages); the race just stays without it if it fails
  fetch('flyby.mp3').then(res => res.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(buf => { sound.flyby = buf; }).catch(() => {});
  applyVolume();
}

// The recording peaks FLYBY_PEAK s in, so it starts that long before the car's closest approach to the camera
const FLYBY_PEAK = 1.45;
function playFlyby(v, closest, speed) {
  const ctx = sound.ctx, src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = sound.flyby;
  src.playbackRate.value = clamp(state.speedFactor, 0.5, 2);   // slow motion stretches it with the cars
  g.gain.value = 0.5 * clamp(7 / Math.max(closest, 3), 0.25, 1) * clamp(speed / 60, 0.4, 1);   // nearer and faster = louder
  v.flyPan = new StereoPannerNode(ctx);
  src.connect(g).connect(v.flyPan).connect(sound.pause);
  src.onended = () => { v.flyPan = null; };
  src.start();
  v.flyCool = 5;
}

// AudioListener position/orientation as AudioParams where supported (Chrome, Safari), the old setters otherwise (Firefox)
function placeListener(L, p, f, u, now) {
  if (L.positionX) {
    for (const [k, val] of [['positionX', p.x], ['positionY', p.y], ['positionZ', p.z], ['forwardX', f.x], ['forwardY', f.y],
      ['forwardZ', f.z], ['upX', u.x], ['upY', u.y], ['upZ', u.z]]) L[k].setTargetAtTime(val, now, 0.01);
  } else {
    L.setPosition(p.x, p.y, p.z);
    L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z);
  }
}
window.addEventListener('pointerdown', initSound);
window.addEventListener('keydown', initSound);
document.addEventListener('visibilitychange', () => {   // no droning tone from a background tab
  if (sound.ctx) document.hidden ? sound.ctx.suspend() : sound.ctx.resume();
});

const _fwd = new THREE.Vector3(), _up = new THREE.Vector3(), _right = new THREE.Vector3();
const _camPrev = new THREE.Vector3(), _camVel = new THREE.Vector3(), _rel = new THREE.Vector3(), _vel = new THREE.Vector3(), _to = new THREE.Vector3();
function updateSound(dt) {
  if (!sound.ctx || dt <= 0) return;
  const ctx = sound.ctx, now = ctx.currentTime, cam = camera.position;
  _fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
  _up.set(0, 1, 0).applyQuaternion(camera.quaternion);
  _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
  placeListener(ctx.listener, cam, _fwd, _up, now);
  const set = (p, v, tc = 0.03) => p.setTargetAtTime(v, now, tc);
  _camVel.copy(cam).sub(_camPrev).divideScalar(dt);
  const camJump = _camPrev.lengthSq() === 0 || _camVel.length() > 150;   // camera cut: no velocities this frame
  _camPrev.copy(cam);
  // fly-bys only for a camera standing still (low-angle, aerial, a parked orbit), and not while it settles after a cut
  sound.camStill = camJump || _camVel.length() > 6 ? 0 : (sound.camStill ?? 0) + dt;

  racers.forEach((r, i) => {
    const v = sound.voices[i], c = v.cfg, launched = state.raceT >= r.launch, gs = c.gears;
    // throttle: revving on the grid while the lights come on, then flat out / lifting / braking
    const want = !launched
      ? (state.raceT > r.launch - 4.5 ? 0.45 + 0.4 * Math.sin(state.raceT * 7 + i * 1.7) ** 2 : 0.05)
      : r.aLong > 0.3 ? 1 : r.aLong < -1.5 ? 0 : 0.4;
    v.thr += (want - v.thr) * (1 - Math.exp(-12 * dt));
    // gearbox: upshift at the limiter (a short ignition cut), downshift when the lower gear has room
    if (!launched) v.gear = 1;
    while (launched && v.gear < gs.length && r.speed > 0.97 * gs[v.gear - 1]) { v.gear++; v.cut = 0.07; }
    while (v.gear > 1 && r.speed < 0.84 * gs[v.gear - 2]) { v.gear--; v.cut = 0.04; }
    v.cut = Math.max(0, v.cut - dt);
    const clutch = c.idle + (0.8 * c.max - c.idle) * v.thr;   // slipping clutch on the grid and off the line
    const rpm = Math.max(c.idle, c.max * r.speed / gs[v.gear - 1], v.gear === 1 ? clutch : 0);
    v.rpm += (Math.min(rpm, c.max) - v.rpm) * (1 - Math.exp(-25 * dt));

    // Doppler from how fast the car closes on the listener
    const d = r.car.position.distanceTo(cam);
    let closing = v.dist === null || camJump ? 0 : (v.dist - d) / dt;
    if (Math.abs(closing) > 150) closing = 0;   // a scene restart teleported the car
    v.dist = d;
    v.dop += (clamp(343 / (343 - clamp(closing, -150, 150)), 0.7, 1.5) - v.dop) * (1 - Math.exp(-10 * dt));

    const f = v.rpm / 60 * c.cyl / 2 * v.dop, load = v.rpm / c.max;
    set(v.o1.frequency, f, 0.015); set(v.o2.frequency, f * 1.007, 0.015); set(v.o3.frequency, f / 2, 0.015);
    set(v.nBand.frequency, f * 1.5, 0.02);
    set(v.nGain.gain, 0.15 + 0.35 * v.thr);
    set(v.lp.frequency, 250 + c.bright * (0.25 + 0.75 * v.thr) * load);
    set(v.amp.gain, c.level * (0.4 + 0.6 * v.thr) * (v.cut > 0 ? 0.3 : 1) * (v.flyPan ? 0.6 : 1), 0.02);
    set(v.turbo.frequency, (1800 + 5200 * load) * v.dop);
    set(v.turboGain.gain, c.turbo * v.thr * load);
    const p = r.car.position;
    set(v.panner.positionX, p.x, 0.01); set(v.panner.positionY, p.y + 0.5, 0.01); set(v.panner.positionZ, p.z, 0.01);

    // fly-by: predict the closest approach from the car's velocity relative to the camera
    v.prevPos ??= p.clone();
    _vel.copy(p).sub(v.prevPos).divideScalar(dt);
    v.prevPos.copy(p);
    v.flyCool = Math.max(0, (v.flyCool ?? 0) - dt);
    _rel.copy(_vel).sub(_camVel);
    _to.copy(p).sub(cam);
    const sp = _rel.length();
    if (sound.flyby && sound.camStill > 0.6 && !v.flyPan && v.flyCool === 0 && sp > 18 && sp < 150) {
      const tMin = -_to.dot(_rel) / (sp * sp), closest = _to.clone().addScaledVector(_rel, tMin).length();
      if (tMin > FLYBY_PEAK - 0.1 && tMin < FLYBY_PEAK + 0.1 && closest < 14) playFlyby(v, closest, sp);
    }
    if (v.flyPan) set(v.flyPan.pan, clamp(_to.normalize().dot(_right), -0.9, 0.9), 0.05);
  });
  set(sound.wind.gain, cameraMode === 'onboard' ? 0.12 * Math.min(1, target.speed / 85) ** 2 : 0, 0.2);
}

/* =====================================================================
   13. ANIMATION LOOP
   ===================================================================== */
const tagEl = document.querySelector('#hud .tag');
document.getElementById('speed').addEventListener('input', e => state.speedFactor = parseFloat(e.target.value));
const pauseBtn = document.getElementById('pause');
pauseBtn.addEventListener('click', () => {
  state.paused = !state.paused;
  pauseBtn.textContent = state.paused ? 'Lanjut' : 'Jeda';
  pauseBtn.classList.toggle('active', state.paused);
  applyVolume();   // engines fade out while paused
});
applyVolume();
let hudTimer = 0;

function animate() {
  requestAnimationFrame(animate);
  // the slider scales simulated time (slow motion .. 2x), the physics itself is untouched
  const dt = state.paused ? 0 : Math.min(clock.getDelta(), 0.05) * state.speedFactor;
  if (state.paused) clock.getDelta();

  for (let n = Math.ceil(dt / 0.02), h = dt / n; n-- > 0;) stepPhysics(h);   // substeps keep car-following stable at 2x
  placeCars(dt);
  dustTrail.update(dt);
  wakeTrail.update(dt);

  const lit = state.raceT < GO ? Math.max(0, Math.min(5, Math.floor((state.raceT - 1) / 0.7) + 1)) : 0;
  startLights.forEach((m, k) => m.emissiveIntensity = k < lit ? 6 : 0);

  // shadows follow the action
  sun.position.copy(focus).addScaledVector(SUN_DIR, 180);
  sun.target.position.copy(focus);

  if (cameraMode === 'follow') {
    const delta = focus.clone().sub(lastFocus);
    camera.position.add(delta);
    controls.target.add(delta);
  } else if (cameraMode === 'chase') {
    const f = target.frame;
    const want = focus.clone().addScaledVector(f.t, -11).addScaledVector(f.y, 3.2);
    camera.position.lerp(want, 1 - Math.exp(-6 * (dt || 0.016)));
    controls.target.copy(focus).addScaledVector(f.t, 10);
    camera.lookAt(controls.target);
  } else if (cameraMode === 'onboard') {
    const body = target.car.userData.body;   // mounted on the sprung body, so it rolls, dives and buzzes with it
    camera.position.copy(target.car.userData.onboard).applyMatrix4(body.matrixWorld);
    camera.quaternion.copy(target.car.quaternion).multiply(body.quaternion).multiply(ONBOARD_ROT);
  }
  lastFocus.copy(focus);

  if (controls.enabled) controls.update();
  sky.position.copy(camera.position);
  updateSound(dt);

  hudTimer += dt;
  if (hudTimer > 0.15) {
    hudTimer = 0;
    tagEl.textContent = state.raceT < GO ? `START · LAMPU ${lit}/5` : 'LIVE · GOLDEN HOUR';
    const order = [...racers].sort((a, b) => b.dist - a.dist);
    for (const r of racers) {
      r.el.innerHTML = `${r.drs ? '<em class="drs">DRS</em>' : ''}P${order.indexOf(r) + 1} · ${Math.round(r.speed * 3.6)} km/j`;
    }
  }
  renderer.render(scene, camera);
}

const clock = new THREE.Clock();
startRace();
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  dustTrail.material.uniforms.uScale.value = wakeTrail.material.uniforms.uScale.value = window.innerHeight * 0.5;
});
