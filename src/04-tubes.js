
// ---------- 04 · tube pieces: variable-section tubes, ornaments, matching jagged fracture caps ----------
// A breakable "tube def" lives in its own definition space. An entity holds a range {lo, hi} of cuts along the
// def axis t. Splitting a range at t0 yields two ranges that share one cut, so both halves evaluate the same jag
// and cap surface and interlock exactly.
const REF_Z = new THREE.Vector3(0, 0, 1);
const _tA = new THREE.Vector3(), _tB = new THREE.Vector3(), _tC = new THREE.Vector3(), _tT = new THREE.Vector3(), _tN = new THREE.Vector3(), _tBn = new THREE.Vector3();

function tubeFrame(tube, u, C, T, N, B) {
  const e = 2e-3;
  tube.center(clamp(u, 0, 1), C);
  tube.center(clamp(u + e, 0, 1), _tA); tube.center(clamp(u - e, 0, 1), _tB);
  T.subVectors(_tA, _tB).normalize();
  const ref = tube.ref || REF_Z;
  N.copy(ref).addScaledVector(T, -ref.dot(T));
  if (N.lengthSq() < 1e-6) { N.set(1, 0, 0).addScaledVector(T, -T.x); }
  N.normalize(); B.crossVectors(T, N);
}
function tubePoint(tube, u, th, out) {
  tubeFrame(tube, u, _tC, _tT, _tN, _tBn);
  const s = tube.sec(u, th);
  return out.copy(_tC).addScaledVector(_tN, s[0]).addScaledVector(_tBn, s[1]);
}
function tubeLength(tube) {
  let L = 0; const a = new THREE.Vector3(), b = new THREE.Vector3();
  tube.center(0, a); for (let i = 1; i <= 24; i++) { tube.center(i / 24, b); L += a.distanceTo(b); a.copy(b); }
  return L;
}
// Straight / bowed tube from A to B with a section function sec(u, th) -> [alongN, alongB].
function tubeLine(A, B, sec, opt = {}) {
  const a = A.clone(), b = B.clone(), bowDir = (opt.bowDir || new THREE.Vector3(0, 0, 1)).clone(), bow = opt.bow || 0;
  const t = { center: (u, o) => o.copy(a).lerp(b, u).addScaledVector(bowDir, bow * Math.sin(Math.PI * u)), sec, ref: opt.ref || REF_Z, tA: opt.tA ?? 0, tB: opt.tB ?? 1, nu: opt.nu || 0, ao: opt.ao };
  t.len = tubeLength(t); return t;
}
function tubeCurve(fn, sec, opt = {}) {
  const t = { center: fn, sec, ref: opt.ref || REF_Z, tA: opt.tA ?? 0, tB: opt.tB ?? 1, nu: opt.nu || 0, ao: opt.ao };
  t.len = tubeLength(t); return t;
}
// Section shapes.
const secEllipse = (rf, ka = 1, kb = 1, bump = null) => (u, th) => {
  let r = rf(u); if (bump) r *= 1 + bump(u, th);
  return [Math.cos(th) * r * ka, Math.sin(th) * r * kb];
};
const secRect = (w, h, n = 7, wf = null) => (u, th) => {
  const c = Math.cos(th), s = Math.sin(th), k = wf ? wf(u) : 1;
  return [Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * w * 0.5 * k, Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * h * 0.5 * k];
};
// Long-bone radius profile: narrow shaft, asymmetric flared ends.
const boneProfile = (rs, kA, kB, pA = 6, pB = 6) => (u) => rs * (1 + kA * Math.pow(1 - u, pA) + kB * Math.pow(u, pB) + 0.06 * Math.sin(u * 9.0));

function makeCut(t, amp, seed) { return { t, amp, seed: seed >>> 0 }; }

// Boundary function of a cut on a given tube (in tube-local u).
function cutOnTube(cut, tube, kind) {
  const span = tube.tB - tube.tA, u0 = (cut.t - tube.tA) / span;
  if (u0 <= 0.015 || u0 >= 0.985) return null;
  const ampU = cut.amp / tube.len, jf = jagFn(cut.seed, kind), jf2 = jagFn(cut.seed + 101, kind);
  return { u0, ampU, f: (th) => clamp(u0 + ampU * jf(th), 0.012, 0.988), cap: (th, rho) => clamp(u0 + ampU * (jf(th) * Math.pow(rho, 1.4) + 0.32 * jf2(th + rho * 2.0) * 4 * rho * (1 - rho)), 0.012, 0.988) };
}

function addTubeSurface(gb, tube, ua, ub, nu, nvBase) {
  const nv = Math.max(2, Math.round(nvBase));
  const pt = new THREE.Vector3();
  gb.grid((uu, v, o, ao) => {
    const th = uu * TAU, u = lerp(ua(th), ub(th), v);
    tubePoint(tube, u, th, pt); o.copy(pt);
    if (tube.ao) ao.v = tube.ao(u, th);
  }, nu, nv);
}
function addEndCap(gb, tube, u, sign, nu) {
  tubeFrame(tube, u, _tC, _tT, _tN, _tBn);
  const nx = _tT.x * sign, ny = _tT.y * sign, nz = _tT.z * sign;
  const c = gb.vert(_tC.x, _tC.y, _tC.z, nx, ny, nz), ring = [];
  const pt = new THREE.Vector3();
  for (let i = 0; i < nu; i++) { tubePoint(tube, u, (i / nu) * TAU, pt); ring.push(gb.vert(pt.x, pt.y, pt.z, nx, ny, nz)); }
  for (let i = 0; i < nu; i++) gb.tri(0, c, ring[i], ring[(i + 1) % nu]);
}
// Fracture cap: rings rho 1..0 over the same jag function; group 1 (cut material), aRim = rho.
function addCutCap(gb, tube, cb, sign, nu) {
  const K = 4, P = [];
  for (let k = 0; k <= K; k++) {
    const rho = 1 - k / K, row = [];
    for (let i = 0; i < nu; i++) {
      const th = (i / nu) * TAU, u = cb.cap(th, rho);
      tubeFrame(tube, u, _tC, _tT, _tN, _tBn);
      const s = tube.sec(u, th);
      row.push(new THREE.Vector3().copy(_tC).addScaledVector(_tN, s[0] * rho).addScaledVector(_tBn, s[1] * rho));
    }
    P.push(row);
  }
  tubeFrame(tube, cb.u0, _tC, _tT, _tN, _tBn);
  const ax = _tT.clone().multiplyScalar(sign), idx = [];
  const dT = new THREE.Vector3(), dR = new THREE.Vector3(), n = new THREE.Vector3();
  for (let k = 0; k <= K; k++) {
    const row = [];
    for (let i = 0; i < nu; i++) {
      const p = P[k][i];
      dT.subVectors(P[k][(i + 1) % nu], P[k][(i + nu - 1) % nu]);
      dR.subVectors(P[Math.min(k + 1, K)][i], P[Math.max(k - 1, 0)][i]);
      n.crossVectors(dT, dR);
      if (n.lengthSq() < 1e-14 || k === K) n.copy(ax); else { n.normalize(); if (n.dot(ax) < 0) n.negate(); n.lerp(ax, 0.25).normalize(); }
      row.push(gb.vert(p.x, p.y, p.z, n.x, n.y, n.z, 1, 1 - k / K, 1));
    }
    idx.push(row);
  }
  for (let k = 0; k < K; k++) for (let i = 0; i < nu; i++) {
    const a = idx[k][i], b = idx[k][(i + 1) % nu], c = idx[k + 1][i], d = idx[k + 1][(i + 1) % nu];
    gb.tri(1, a, b, d); gb.tri(1, a, d, c);
  }
}

// Box colliders that follow the centreline of a tube portion.
function tubeColliders(tube, ua, ub, out, scale = 0.9) {
  const len = tube.len * (ub - ua), n = Math.max(1, Math.round(len / 0.13));
  const C1 = new THREE.Vector3(), C2 = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), Cm = new THREE.Vector3();
  for (let s = 0; s < n; s++) {
    const u1 = lerp(ua, ub, s / n), u2 = lerp(ua, ub, (s + 1) / n), um = (u1 + u2) / 2;
    tube.center(u1, C1); tube.center(u2, C2);
    tubeFrame(tube, um, Cm, T, N, B);
    T.subVectors(C2, C1); const l = T.length(); T.normalize();
    N.addScaledVector(T, -N.dot(T)).normalize();
    let ha = 0.004, hb = 0.004;
    for (let i = 0; i < 8; i++) { const sc = tube.sec(um, (i / 8) * TAU); ha = Math.max(ha, Math.abs(sc[0])); hb = Math.max(hb, Math.abs(sc[1])); }
    const Z = new THREE.Vector3().crossVectors(N, T);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(N, T, Z));
    out.push({ type: 'box', p: C1.clone().add(C2).multiplyScalar(0.5), q, h: [ha * scale, Math.max(0.004, l * 0.5), hb * scale] });
  }
}

// Build visual + collider description for a tube def over a range.
function buildTubeRange(def, range) {
  const gb = new GB(), cols = [], nuQ = QS().segs;
  const lo = range.lo, hi = range.hi;
  const tLo = lo ? lo.t : -1e9, tHi = hi ? hi.t : 1e9;
  for (const tube of def.tubes) {
    const nu = tube.nu || nuQ;
    const cl = lo ? cutOnTube(lo, tube, def.kind) : null, ch = hi ? cutOnTube(hi, tube, def.kind) : null;
    const mid = (tube.tA + tube.tB) / 2;
    if (!cl && !ch && (mid < tLo || mid > tHi)) continue;
    if (!cl && lo && tube.tB <= tLo) continue;
    if (!ch && hi && tube.tA >= tHi) continue;
    const ua = cl ? cl.f : () => 0, ub = ch ? ch.f : () => 1;
    const uaM = cl ? cl.u0 : 0, ubM = ch ? ch.u0 : 1;
    if (ubM - uaM < 0.02) continue;
    const nvBase = (tube.nv || Math.max(4, tube.len / 0.025)) * (ubM - uaM) + 1;
    addTubeSurface(gb, tube, ua, ub, nu, nvBase);
    if (cl) addCutCap(gb, tube, cl, -1, nu); else if (!tube.noCap) addEndCap(gb, tube, 0, -1, nu);
    if (ch) addCutCap(gb, tube, ch, 1, nu); else if (!tube.noCap) addEndCap(gb, tube, 1, 1, nu);
    if (!tube.noCol) tubeColliders(tube, uaM, ubM, cols, tube.colScale || 0.9);
  }
  for (const o of def.orns) {
    if (o.t < tLo || o.t > tHi) continue;
    gb.append(o.gb);
    if (o.col) for (const c of o.col) cols.push(c);
  }
  return { gb, cols };
}
function tOfTube(def, P) {
  const tube = def.tubes[0], c = new THREE.Vector3();
  let best = 0, bd = 1e9;
  for (let i = 0; i <= 40; i++) { tube.center(i / 40, c); const d = c.distanceToSquared(P); if (d < bd) { bd = d; best = i / 40; } }
  return tube.tA + best * (tube.tB - tube.tA);
}
// Choose the nearest prepared fracture site inside the current range.
function nearestSite(def, range, t) {
  const lo = range.lo ? range.lo.t + 0.07 : -1e9, hi = range.hi ? range.hi.t - 0.07 : 1e9;
  let best = null, bd = 1e9;
  for (const s of def.sites) if (s > lo && s < hi && Math.abs(s - t) < bd) { bd = Math.abs(s - t); best = s; }
  return best;
}
function splitTubeRange(range, t0, amp) {
  const cut = makeCut(t0 + rnd(-0.012, 0.012), amp, (Math.random() * 1e9) | 0);
  return [{ lo: range.lo, hi: cut }, { lo: cut, hi: range.hi }];
}

// Ornament helper: ellipsoid in def space with optional sphere collider.
function orn(t, gb, col) { return { t, gb, col: col || null }; }
function ellG(c, r, q = null, nu = 12, nv = 8, deform = null) { return new GB().ellipsoid(c.x, c.y, c.z, r.x, r.y, r.z, q, nu, nv, deform); }
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const sphCol = (p, r) => ({ type: 'sph', p: p.clone(), r });
const boxCol = (p, h, q = null) => ({ type: 'box', p: p.clone(), q: q || new THREE.Quaternion(), h });
