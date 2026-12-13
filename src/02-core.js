// ---------- 02 · core: libraries, renderer, lights, environment, utilities ----------
const $ = (id) => document.getElementById(id);
const IS_TOUCH = matchMedia('(pointer: coarse)').matches;
const IS_NARROW = matchMedia('(max-width: 720px)').matches;

{ // WebGL 2 must exist before we spend time downloading libraries.
  const probe = document.createElement('canvas');
  const gl2 = probe.getContext('webgl2');
  if (!gl2) {
    window.showFatal('Браузер или видеокарта не поддерживают WebGL 2. Обновите браузер или включите аппаратное ускорение в настройках.', 'WebGL2 context unavailable');
    throw new Error('WebGL2 unavailable');
  }
  const lose = gl2.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
}

let THREE, CANNON;
try {
  [THREE, CANNON] = await Promise.all([import('three'), import('cannon-es')]);
} catch (e) {
  window.showFatal('Не удалось загрузить библиотеки Three.js 0.160 или cannon-es 0.20 с cdn.jsdelivr.net. Проверьте подключение к интернету и нажмите «Повторить».', String((e && e.message) || e));
  throw e;
}

// ---- math helpers ----
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
let globalRand = mulberry32(20261213);
const rnd = (a = 0, b = 1) => a + (b - a) * globalRand();
function hash1(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise1(x, seed = 0) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash1(i + seed * 57.31), hash1(i + 1 + seed * 57.31), u) * 2 - 1; }
function vnoise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const h = (a, b, c) => hash1(a * 1.0 + b * 57.0 + c * 113.0);
  const x00 = lerp(h(ix, iy, iz), h(ix + 1, iy, iz), ux), x10 = lerp(h(ix, iy + 1, iz), h(ix + 1, iy + 1, iz), ux);
  const x01 = lerp(h(ix, iy, iz + 1), h(ix + 1, iy, iz + 1), ux), x11 = lerp(h(ix, iy + 1, iz + 1), h(ix + 1, iy + 1, iz + 1), ux);
  return lerp(lerp(x00, x10, uy), lerp(x01, x11, uy), uz) * 2 - 1;
}
// Periodic jag profile around a fracture ring: both fragments evaluate the same function, so the edges interlock.
function jagFn(seed, kind) {
  const r = mulberry32(seed * 7919 + 13), ph = [], am = [];
  for (let k = 1; k <= 7; k++) { ph.push(r() * TAU); am.push((0.55 + r() * 0.6) / k); }
  const sp = r() * TAU, sp2 = r() * TAU;
  return (th) => {
    let v = 0; for (let k = 0; k < 7; k++) v += am[k] * Math.sin((k + 1) * th + ph[k]);
    if (kind === 'wood') v = v * 0.45 + 1.3 * Math.pow(Math.abs(Math.sin(3.5 * th + sp)), 7) - 0.9 * Math.pow(Math.abs(Math.sin(2.5 * th + sp2)), 9);
    return v;
  };
}

// ---- quality presets ----
const QUALITY = {
  eco: { pr: 1, shadow: 512, oct: 2, particles: 260, post: false, segs: 10, label: 'Экономный' },
  normal: { pr: Math.min(devicePixelRatio, 1.5), shadow: 1024, oct: 3, particles: 700, post: false, segs: 14, label: 'Обычный' },
  high: { pr: Math.min(devicePixelRatio, 2), shadow: 2048, oct: 4, particles: 1400, post: true, segs: 18, label: 'Высокое' }
};
let quality = (IS_TOUCH || IS_NARROW) ? 'eco' : 'normal';
const QS = () => QUALITY[quality];

// ---- renderer ----
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(QS().pr);
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
window.__glslErrors = [];
renderer.debug.checkShaderErrors = true;
renderer.debug.onShaderError = (gl, program, vs, fs) => {
  const log = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].filter(Boolean).join('\n');
  window.__glslErrors.push(log);
  console.error('GLSL compile error:\n' + log);
  if (!window.__booted) window.showFatal('Ошибка компиляции шейдера.', log);
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0d10);
scene.fog = new THREE.Fog(0x0b0d10, 10, 24);
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.03, 60);
camera.position.set(0.62, 1.28, 3.5);

// Shared uniforms: time and noise octave count (quality) for every procedural shader.
const G = { uTime: { value: 0 }, uOct: { value: QS().oct } };

// ---- lights: neutral top key, cold side, narrow amber rim ----
const hemi = new THREE.HemisphereLight(0x8d97a3, 0x17140f, 0.42);
scene.add(hemi);
const key = new THREE.DirectionalLight(0xfff3e4, 2.3);
key.position.set(0.9, 6.5, 2.6); key.target.position.set(-0.2, 0.8, 0.1);
key.castShadow = true;
Object.assign(key.shadow.camera, { left: -4.2, right: 4.2, top: 4.2, bottom: -4.2, near: 1, far: 14 });
key.shadow.mapSize.set(QS().shadow, QS().shadow);
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.025; key.shadow.radius = 3;
scene.add(key, key.target);
const cool = new THREE.DirectionalLight(0x86a9ff, 1.05);
cool.position.set(-5.5, 2.0, -0.8); cool.target.position.set(0, 1.2, 0);
scene.add(cool, cool.target);
const rim = new THREE.SpotLight(0xff9a3c, 42, 10, 0.34, 0.65, 1.4);
rim.position.set(0.35, 3.3, -2.7); rim.target.position.set(0, 1.25, 0);
scene.add(rim, rim.target);
const lampLight = new THREE.PointLight(0xffa553, 3.5, 5, 1.6);
lampLight.position.set(1.55, 2.45, -3.55);
scene.add(lampLight);

// ---- procedural environment for reflections (dark room with strip lights) ----
function buildEnvironment() {
  const s = new THREE.Scene();
  const disposables = [];
  const room = new THREE.Mesh(new THREE.BoxGeometry(14, 6, 12), new THREE.MeshBasicMaterial({ color: 0x1a1c20, side: THREE.BackSide }));
  room.position.y = 3; s.add(room); disposables.push(room);
  const strip = (x, y, z, w, h, color, k, rx, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); s.add(m); disposables.push(m);
  };
  strip(-2.2, 5.9, -1.5, 3.2, 0.25, 0xffffff, 7, -Math.PI / 2, 0);
  strip(2.4, 5.9, 0.8, 3.2, 0.25, 0xffffff, 7, -Math.PI / 2, 0);
  strip(0, 5.9, 3.2, 4, 0.25, 0xfff2dc, 5, -Math.PI / 2, 0);
  strip(-6.9, 2.4, 0, 4, 1.0, 0x7fa4ff, 1.6, 0, Math.PI / 2);
  strip(1.6, 2.5, -5.9, 0.6, 0.6, 0xffa040, 4, 0, 0);
  strip(0, 0.02, 0, 10, 10, 0x2a2622, 1, -Math.PI / 2, 0);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.035);
  pm.dispose();
  disposables.forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
  return rt.texture;
}
scene.environment = buildEnvironment();

// ---- geometry builder: positions in "definition space", two index groups (0 surface, 1 fracture surface) ----
// Attributes: aCut (1 on fracture caps), aRim (0 centre .. 1 outer rim of a cap), aAO (baked cavity darkening).
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
class GB {
  constructor() { this.p = []; this.n = []; this.c = []; this.r = []; this.a = []; this.idx = [[], []]; }
  get count() { return this.p.length / 3; }
  vert(x, y, z, nx, ny, nz, cut = 0, rim = 0, ao = 1) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(cut); this.r.push(rim); this.a.push(ao);
    return this.p.length / 3 - 1;
  }
  // Triangle with winding fixed against the average vertex normal so faces always point outwards.
  tri(g, a, b, c) {
    const P = this.p, N = this.n;
    _v1.set(P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]);
    _v2.set(P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]);
    _v1.cross(_v2);
    const d = _v1.x * (N[a * 3] + N[b * 3] + N[c * 3]) + _v1.y * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + _v1.z * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]);
    if (d >= 0) this.idx[g].push(a, b, c); else this.idx[g].push(a, c, b);
  }
  // Closed parametric surface: f(u, v, out, aoOut) with u around (periodic), v along [0,1]. Normals from grid differences.
  grid(f, nu, nv, opt = {}) {
    const g = opt.group || 0, cut = opt.cut || 0, P = [], AO = [];
    const ao = { v: 1 };
    for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) {
      const o = new THREE.Vector3(); ao.v = 1; f(i / nu, j / nv, o, ao); P.push(o); AO.push(ao.v);
    }
    const at = (i, j) => P[clamp(j, 0, nv) * nu + ((i % nu) + nu) % nu];
    const gc = new THREE.Vector3(); P.forEach((p) => gc.add(p)); gc.multiplyScalar(1 / P.length);
    const base = this.count, nrm = [];
    for (let j = 0; j <= nv; j++) {
      const rc = new THREE.Vector3(); for (let i = 0; i < nu; i++) rc.add(at(i, j)); rc.multiplyScalar(1 / nu);
      let rr = 0; for (let i = 0; i < nu; i++) rr += at(i, j).distanceTo(rc); rr /= nu;
      for (let i = 0; i < nu; i++) {
        const p = at(i, j);
        _v1.subVectors(at(i + 1, j), at(i - 1, j));
        _v2.subVectors(at(i, j + 1), at(i, j - 1));
        const n = new THREE.Vector3().crossVectors(_v1, _v2);
        const ref = _v3.subVectors(p, rr > 1e-5 ? rc : gc);
        if (n.lengthSq() < 1e-14) n.copy(ref);
        if (n.dot(ref) < 0) n.negate();
        nrm.push(n.normalize());
      }
    }
    for (let k = 0; k < P.length; k++) { const p = P[k], n = nrm[k]; this.vert(p.x, p.y, p.z, n.x, n.y, n.z, cut, 0, AO[k]); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * nu + i, b = base + j * nu + (i + 1) % nu, c = base + (j + 1) * nu + i, d = base + (j + 1) * nu + (i + 1) % nu;
      this.tri(g, a, b, d); this.tri(g, a, d, c);
    }
    return this;
  }
  ellipsoid(cx, cy, cz, rx, ry, rz, q = null, nu = 12, nv = 8, deform = null) {
    const qq = q || new THREE.Quaternion();
    return this.grid((u, v, o, ao) => {
      const th = u * TAU, ph = -Math.PI / 2 + v * Math.PI;
      o.set(Math.cos(th) * Math.cos(ph) * rx, Math.sin(ph) * ry, Math.sin(th) * Math.cos(ph) * rz);
      if (deform) deform(o, u, v, ao);
      o.applyQuaternion(qq); o.x += cx; o.y += cy; o.z += cz;
    }, nu, nv);
  }
  append(other, m = null) {
    const base = this.count, nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null, flip = m && m.determinant() < 0;
    for (let k = 0; k < other.count; k++) {
      _v1.fromArray(other.p, k * 3); _v2.fromArray(other.n, k * 3);
      if (m) { _v1.applyMatrix4(m); _v2.applyMatrix3(nm).normalize(); }
      this.vert(_v1.x, _v1.y, _v1.z, _v2.x, _v2.y, _v2.z, other.c[k], other.r[k], other.a[k]);
    }
    for (let g = 0; g < 2; g++) { const I = other.idx[g]; for (let k = 0; k < I.length; k += 3) { if (flip) this.idx[g].push(I[k] + base, I[k + 2] + base, I[k + 1] + base); else this.idx[g].push(I[k] + base, I[k + 1] + base, I[k + 2] + base); } }
    return this;
  }
  toGeo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aCut', new THREE.Float32BufferAttribute(this.c, 1));
    g.setAttribute('aRim', new THREE.Float32BufferAttribute(this.r, 1));
    g.setAttribute('aAO', new THREE.Float32BufferAttribute(this.a, 1));
    const i0 = this.idx[0], i1 = this.idx[1];
    g.setIndex(i0.concat(i1));
    g.addGroup(0, i0.length, 0);
    if (i1.length) g.addGroup(i0.length, i1.length, 1);
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
// Plain THREE geometry -> GB (adds the custom attributes with neutral values).
function gbFromGeometry(geo, m = null) {
  const gb = new GB(), src = geo.index ? geo.toNonIndexed() : geo;
  const P = src.attributes.position, N = src.attributes.normal;
  const out = new GB();
  for (let k = 0; k < P.count; k++) out.vert(P.getX(k), P.getY(k), P.getZ(k), N.getX(k), N.getY(k), N.getZ(k));
  for (let k = 0; k < P.count; k += 3) out.idx[0].push(k, k + 1, k + 2);
  if (src !== geo) src.dispose();
  return m ? gb.append(out, m) : out;
}
const qFromTo = (a, b) => new THREE.Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize());
const Y_UP = new THREE.Vector3(0, 1, 0);
