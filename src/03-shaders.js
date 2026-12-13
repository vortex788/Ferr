
// ---------- 03 · GLSL: bone, damage/crack, cut surface, glass, wood, ceramic, plaster, outline, particles ----------
// All solid materials are MeshStandardMaterial + onBeforeCompile, so PBR lighting, shadows and sRGB output stay intact.
const GLSL_NOISE = /* glsl */`
uniform float uTime; uniform int uOct;
float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { if (i >= uOct) break; s += a * vn(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s; }
float cellD(vec3 p){ vec3 i = floor(p), f = fract(p); float d = 1.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z)); vec3 o = vec3(h3(i + g), h3(i + g + 11.3), h3(i + g + 27.1));
    d = min(d, length(g + o - f)); }
  return d; }
`;

const GLSL_VERT_HEAD = /* glsl */`
attribute float aCut; attribute float aRim; attribute float aAO;
uniform vec3 uOrigin; uniform vec3 uBendP; uniform vec3 uBendDir; uniform vec3 uBendAxis; uniform float uBendAng;
varying vec3 vLP; varying vec3 vLN; varying float vRim; varying float vAO;
vec3 rotAx(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
float bendW(vec3 p){ return uBendAng * smoothstep(0.0, 0.035, dot(p - uBendP, uBendDir)); }
`;
const GLSL_BEGIN_NORMAL = /* glsl */`
vec3 objectNormal = vec3(normal);
{ float bw = bendW(position); if (bw != 0.0) objectNormal = rotAx(objectNormal, uBendAxis, bw); }
`;
const GLSL_BEGIN_VERTEX = /* glsl */`
vec3 transformed = vec3(position);
{ float bw = bendW(position); if (bw != 0.0) transformed = uBendP + rotAx(position - uBendP, uBendAxis, bw); }
vLP = position + uOrigin; vLN = normal; vRim = aRim; vAO = aAO;
`;

// Damage: loaded point, fracture direction, stress (live, 0..1), crack (permanent), event time.
const GLSL_CRACK = /* glsl */`
uniform vec3 uDmgP; uniform vec3 uDmgDir; uniform float uStress; uniform float uCrack; uniform float uDmgT; uniform float uSeed;
varying vec3 vLP; varying vec3 vLN; varying float vRim; varying float vAO;
float crackMask(vec3 p){
  float k = max(uStress, uCrack * smoothstep(0.0, 0.18, uTime - uDmgT));
  if (k <= 0.002) return 0.0;
  vec3 q = p - uDmgP; float al = dot(q, uDmgDir); float d = length(q);
  float reach = 0.01 + 0.075 * k;
  float m = 1.0 - smoothstep(reach * 0.5, reach, d);
  if (m <= 0.0) return 0.0;
  float j = (vn(p * 150.0 + uSeed) - 0.5) * 0.005 + (vn(p * 38.0 + uSeed * 3.1) - 0.5) * 0.009;
  float ring = 1.0 - smoothstep(0.0003, 0.0012 + 0.0009 * k, abs(al + j));
  vec3 t1 = normalize(cross(uDmgDir, vec3(0.31, 0.83, 0.46))); vec3 t2 = cross(uDmgDir, t1);
  float ang = atan(dot(q, t2), dot(q, t1));
  float f = vn(vec3(al * 70.0, ang * 3.0, uSeed)) + 0.25 * vn(p * 260.0);
  float br = (1.0 - smoothstep(0.0, 0.05, abs(f - 0.62))) * (1.0 - smoothstep(0.0, reach * 0.45, abs(al)));
  return max(ring, br * 0.75) * m * smoothstep(0.0, 0.2, k);
}
`;

// Surface colour per material kind (KIND: 0 bone, 1 wood, 2 ceramic, 3 plaster). CUT selects the fracture-surface shader.
const GLSL_SOLID_COLOR = /* glsl */`
vec3 P = vLP; float rgh = roughness; float crk = 0.0; float sssK = 0.0;
#if CUT == 0
  crk = crackMask(P);
  #if KIND == 0
    float n1 = fbm(P * 7.0);
    float fib = vn(vec3(P.x * 240.0, P.y * 9.0, P.z * 240.0));
    float pore = 1.0 - smoothstep(0.06, 0.17, cellD(P * 210.0));
    vec3 c = mix(vec3(0.80, 0.69, 0.50), vec3(0.62, 0.48, 0.30), smoothstep(0.38, 0.8, n1) * 0.55);
    c *= 0.92 + 0.08 * fib; c *= 1.0 - pore * 0.2;
    rgh = 0.6 + 0.16 * n1 + pore * 0.14 + 0.06 * fib;
    sssK = 1.0;
  #elif KIND == 1
    float ring = fract(length(P.yz * vec2(1.0, 1.7) + vec2(0.13, 0.071)) * 52.0 + fbm(P * vec3(1.4, 21.0, 21.0)) * 1.7);
    float streak = fbm(P * vec3(2.2, 95.0, 95.0));
    vec3 c = mix(vec3(0.60, 0.39, 0.19), vec3(0.36, 0.21, 0.09), smoothstep(0.55, 0.97, ring) * 0.75 + streak * 0.25);
    c *= 0.9 + 0.2 * vn(P * vec3(0.8, 6.0, 6.0));
    rgh = 0.72 + 0.12 * streak;
  #elif KIND == 2
    bool outer = dot(vLN.xz, P.xz) > 0.0 || vLN.y < -0.6;
    float a = atan(P.z, P.x);
    float band = 1.0 - smoothstep(0.0015, 0.004, abs(P.y - 0.17 - 0.012 * sin(a * 7.0)));
    band = max(band, 1.0 - smoothstep(0.001, 0.003, abs(P.y - 0.095)));
    float dots = 1.0 - smoothstep(0.004, 0.007, length(vec2(mod(a * 0.035 * 12.0, 0.035) - 0.0175, P.y - 0.13)));
    vec3 c = vec3(0.84, 0.83, 0.80) * (0.97 + 0.03 * vn(P * 60.0));
    if (outer) c = mix(c, vec3(0.16, 0.24, 0.48), max(band, dots) * 0.85); else c *= 0.82;
    rgh = outer ? 0.12 + 0.05 * vn(P * 80.0) : 0.6;
  #else
    float n1 = fbm(P * 30.0);
    float pit = 1.0 - smoothstep(0.04, 0.12, cellD(P * 120.0));
    vec3 c = vec3(0.83, 0.82, 0.79) * (0.9 + 0.12 * n1) * (1.0 - pit * 0.12);
    rgh = 0.95;
  #endif
  c *= mix(0.07, 1.0, vAO);
  c = mix(c, c * vec3(0.32, 0.25, 0.2), crk * 0.85);
  rgh = min(1.0, rgh + crk * 0.25);
#else
  float r = vRim;
  #if KIND == 0
    float tr = cellD(P * 170.0);
    float solid = smoothstep(0.2, 0.42, tr);
    vec3 spongy = mix(vec3(0.30, 0.17, 0.09), vec3(0.74, 0.60, 0.40), solid);
    vec3 c = mix(spongy, vec3(0.86, 0.78, 0.62), smoothstep(0.66, 0.8, r));
    rgh = 0.88;
  #elif KIND == 1
    float rings = fract(length(P.yz * vec2(1.0, 1.7) + vec2(0.13, 0.071)) * 52.0 + fbm(P * 30.0) * 0.8);
    vec3 c = mix(vec3(0.80, 0.62, 0.38), vec3(0.62, 0.43, 0.22), smoothstep(0.6, 1.0, rings));
    c *= 0.86 + 0.22 * vn(P * vec3(160.0, 20.0, 160.0));
    rgh = 0.92;
  #elif KIND == 2
    vec3 c = mix(vec3(0.72, 0.60, 0.50), vec3(0.88, 0.87, 0.84), smoothstep(0.86, 0.95, r));
    c *= 0.92 + 0.1 * vn(P * 140.0);
    rgh = 0.9;
  #else
    vec3 c = vec3(0.86, 0.85, 0.82) * (0.82 + 0.22 * vn(P * 90.0)) * (1.0 - 0.15 * (1.0 - smoothstep(0.03, 0.1, cellD(P * 160.0))));
    rgh = 1.0;
  #endif
#endif
diffuseColor.rgb = c;
`;
// Soft wrap-around scattering on grazing angles for bone: warm, low, and driven by the light that actually hits the surface.
const GLSL_SSS = /* glsl */`
#if KIND == 0 && CUT == 0
{ float ndv = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
  float rimS = pow(1.0 - ndv, 2.6);
  vec3 lit = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
  outgoingLight += lit * vec3(1.0, 0.78, 0.56) * rimS * 0.55; }
#endif
`;

function makeU(origin) {
  return {
    uOrigin: { value: (origin || new THREE.Vector3()).clone() },
    uDmgP: { value: new THREE.Vector3() }, uDmgDir: { value: new THREE.Vector3(0, 1, 0) },
    uStress: { value: 0 }, uCrack: { value: 0 }, uDmgT: { value: -10 }, uSeed: { value: Math.random() * 50 },
    uBendP: { value: new THREE.Vector3() }, uBendDir: { value: new THREE.Vector3(1, 0, 0) }, uBendAxis: { value: new THREE.Vector3(0, 0, 1) }, uBendAng: { value: 0 },
    uTime: G.uTime, uOct: G.uOct
  };
}
const KIND = { bone: 0, wood: 1, ceramic: 2, plaster: 3 };
function makeSolidMat(kind, U, cut) {
  const k = KIND[kind];
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0, envMapIntensity: kind === 'ceramic' ? 1.1 : 0.55 });
  m.defines = { KIND: k, CUT: cut ? 1 : 0 };
  m.userData.U = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + GLSL_VERT_HEAD)
      .replace('#include <beginnormal_vertex>', GLSL_BEGIN_NORMAL)
      .replace('#include <begin_vertex>', GLSL_BEGIN_VERTEX);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL_NOISE + GLSL_CRACK)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + GLSL_SOLID_COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rgh, 0.04, 1.0);')
      .replace('#include <opaque_fragment>', GLSL_SSS + '#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'solid' + k + (cut ? 'c' : 's');
  return m;
}
const solidMats = (kind, U) => [makeSolidMat(kind, U, false), makeSolidMat(kind, U, true)];

// ---- glass: Fresnel, edge tint, branching cracks from the same edge network that later cuts the shards ----
const MAX_SEG = 48;
function makeGlassU(halfX, halfZ) {
  const seg = []; for (let i = 0; i < MAX_SEG; i++) seg.push(new THREE.Vector4());
  return Object.assign(makeU(), {
    uSeg: { value: seg }, uSegN: { value: 0 }, uImp: { value: new THREE.Vector2() }, uReveal: { value: 0 }, uHalf: { value: new THREE.Vector2(halfX, halfZ) }
  });
}
const GLSL_GLASS = /* glsl */`
uniform vec4 uSeg[${MAX_SEG}]; uniform int uSegN; uniform vec2 uImp; uniform float uReveal; uniform vec2 uHalf;
float segD(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0); return length(pa - ba * h); }
`;
const GLSL_GLASS_COLOR = /* glsl */`
vec2 gp = vLP.xz + (vec2(vn(vec3(vLP.xz * 260.0, 1.0)), vn(vec3(vLP.xz * 260.0, 7.0))) - 0.5) * 0.0022;
float gd = 1e3;
for (int i = 0; i < ${MAX_SEG}; i++) { if (i >= uSegN) break; vec4 s = uSeg[i]; if (length(s.xy - uImp) > uReveal) continue; gd = min(gd, segD(gp, s.xy, s.zw)); }
float rv = 1.0 - smoothstep(uReveal * 0.85, uReveal + 1e-4, length(vLP.xz - uImp));
float gCore = (1.0 - smoothstep(0.00035, 0.0011, gd)) * rv;
float gHalo = (1.0 - smoothstep(0.0011, 0.0045, gd)) * rv;
float gEdge = max(smoothstep(0.86, 1.0, max(abs(vLP.x) / uHalf.x, abs(vLP.z) / uHalf.y)), 1.0 - smoothstep(0.35, 0.6, abs(vLN.y)));
diffuseColor.rgb = mix(vec3(0.70, 0.86, 0.82), vec3(0.22, 0.52, 0.42), gEdge);
`;
const GLSL_GLASS_OUT = /* glsl */`
{ float ndv = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
  float fres = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
  float a = clamp(0.1 + fres * 0.55 + gEdge * 0.45 + gHalo * 0.22 + gCore * 0.7, 0.0, 1.0);
  outgoingLight += reflectedLight.indirectSpecular * fres * 1.6 / max(a, 0.15);
  outgoingLight *= 1.0 - gHalo * 0.55;
  outgoingLight += vec3(1.25, 1.35, 1.3) * gCore;
  diffuseColor.a = a; }
`;
function makeGlassMat(U) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1.6 });
  m.userData.U = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + GLSL_VERT_HEAD)
      .replace('#include <beginnormal_vertex>', GLSL_BEGIN_NORMAL)
      .replace('#include <begin_vertex>', GLSL_BEGIN_VERTEX);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL_NOISE + GLSL_CRACK + GLSL_GLASS)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + GLSL_GLASS_COLOR)
      .replace('#include <opaque_fragment>', GLSL_GLASS_OUT + '#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'glass';
  return m;
}

// ---- selection outline: inverted hull, depth-tested so it never shows through opaque objects ----
const outlineU = {
  uW: { value: 0.0032 }, uLoad: { value: 0 }, uA: { value: 0 },
  uBendP: { value: new THREE.Vector3() }, uBendDir: { value: new THREE.Vector3(1, 0, 0) }, uBendAxis: { value: new THREE.Vector3(0, 0, 1) }, uBendAng: { value: 0 }
};
const outlineMat = new THREE.ShaderMaterial({
  uniforms: outlineU, side: THREE.BackSide, transparent: true, depthWrite: false,
  vertexShader: /* glsl */`
    uniform float uW; uniform vec3 uBendP; uniform vec3 uBendDir; uniform vec3 uBendAxis; uniform float uBendAng;
    vec3 rotAx(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
    void main(){
      vec3 p = position; vec3 n = normal;
      float bw = uBendAng * smoothstep(0.0, 0.035, dot(p - uBendP, uBendDir));
      if (bw != 0.0) { p = uBendP + rotAx(p - uBendP, uBendAxis, bw); n = rotAx(n, uBendAxis, bw); }
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vec3 vn = normalize(normalMatrix * n);
      mv.xyz += vn * uW * max(0.6, -mv.z);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */`
    uniform float uLoad; uniform float uA;
    void main(){
      vec3 milk = vec3(0.95, 0.93, 0.88); vec3 amber = vec3(1.0, 0.55, 0.12);
      gl_FragColor = vec4(mix(milk, amber, smoothstep(0.0, 1.0, uLoad)) * 1.3, uA * 0.85);
      #include <colorspace_fragment>
    }`
});

// ---- particles: crumbs and dust, size and alpha by age, colour by material ----
const particleMat = new THREE.ShaderMaterial({
  uniforms: { uScale: { value: innerHeight * 0.5 } }, transparent: true, depthWrite: false,
  vertexShader: /* glsl */`
    attribute vec3 aCol; attribute vec2 aAge; attribute float aSize; attribute float aDust;
    uniform float uScale; varying vec3 vCol; varying float vA; varying float vDust;
    void main(){
      float t = clamp(aAge.x / max(aAge.y, 1e-3), 0.0, 1.0);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      float grow = mix(1.0 - 0.35 * t, 1.0 + 2.6 * t, aDust);
      gl_PointSize = aAge.y > 0.0 ? aSize * grow * uScale / max(0.05, -mv.z) : 0.0;
      vA = aAge.y > 0.0 ? pow(1.0 - t, 1.6) * mix(1.0, 0.32 * smoothstep(0.0, 0.18, t), aDust) : 0.0;
      vCol = aCol; vDust = aDust;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */`
    varying vec3 vCol; varying float vA; varying float vDust;
    void main(){
      vec2 d = gl_PointCoord - 0.5; float r = length(d);
      float soft = mix(1.0 - smoothstep(0.36, 0.5, r), 1.0 - smoothstep(0.0, 0.5, r), vDust);
      if (soft * vA < 0.01) discard;
      gl_FragColor = vec4(vCol * mix(1.0, 0.9, vDust), soft * vA);
      #include <colorspace_fragment>
    }`
});

const metalMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 1, roughness: 0.22 });
const rubberMat = new THREE.MeshStandardMaterial({ color: 0xe0560e, metalness: 0, roughness: 0.55 });
const darkSteel = new THREE.MeshStandardMaterial({ color: 0x2c3035, metalness: 0.75, roughness: 0.42 });
const ghostMat = new THREE.MeshBasicMaterial({ color: 0x9fe3ff, transparent: true, opacity: 0.28, depthWrite: false });
const ghostBad = new THREE.MeshBasicMaterial({ color: 0xff5040, transparent: true, opacity: 0.3, depthWrite: false });
