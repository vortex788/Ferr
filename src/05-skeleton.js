
// ---------- 05 · procedural anatomical skeleton ----------
// Definition space: standing on y = 0, facing +z, about 1.75 m tall. s = +1 is the skeleton's left (+x), s = -1 its right.
// Every body rests with identity orientation in this space, so joint pivots and fragments share one coordinate frame.
const P = (s, x, y, z) => V(s * x, y, z);
const mq = (q, s) => (s > 0 ? q : new THREE.Quaternion(q.x, -q.y, -q.z, q.w));
const eul = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
function newDef(id, name, kind = 'bone') { return { id, name, kind, tubes: [], orns: [], sites: [], gb: new GB(), cols: [], mass: 1, subs: [] }; }
const LONG_SITES = [0.3, 0.5, 0.7];
// Small static bone segment with knuckle-like flared ends.
function smallTube(gb, A, B, r0, r1, nu = 6, ref = REF_Z) {
  const t = tubeLine(A, B, secEllipse((u) => lerp(r0, r1, u) * (1 + 0.3 * Math.pow(Math.abs(2 * u - 1), 6))), { ref, nu });
  addTubeSurface(gb, t, () => 0, () => 1, nu, Math.max(2, t.len / 0.02));
  addEndCap(gb, t, 0, -1, nu); addEndCap(gb, t, 1, 1, nu);
}
const ell = (gb, c, r, q = null, nu = 10, nv = 6, deform = null) => gb.ellipsoid(c.x, c.y, c.z, r.x, r.y, r.z, q, nu, nv, deform);

// Spine centre line: cervical lordosis, thoracic kyphosis, lumbar lordosis.
const spineCurve = new THREE.CatmullRomCurve3([V(0, 1.548, -0.02), V(0, 1.49, -0.027), V(0, 1.44, -0.042), V(0, 1.33, -0.072), V(0, 1.2, -0.07), V(0, 1.1, -0.052), V(0, 1.03, -0.036), V(0, 0.975, -0.042)]);
const spineTable = spineCurve.getSpacedPoints(240);
function spineAt(y) {
  let k = 0; for (let i = 1; i < spineTable.length; i++) if (Math.abs(spineTable[i].y - y) < Math.abs(spineTable[k].y - y)) k = i;
  const a = spineTable[Math.max(0, k - 1)], b = spineTable[Math.min(spineTable.length - 1, k + 1)];
  return { p: spineTable[k].clone(), t: a.clone().sub(b).normalize() };
}
function vertebra(gb, y, w, h, d, spLen, spDrop) {
  const { p: c, t } = spineAt(y), q = qFromTo(Y_UP, t);
  ell(gb, c, V(w, h, d), q, 10, 6);
  const back = V(0, 0, -1).applyQuaternion(q), s0 = c.clone().addScaledVector(back, d * 0.75);
  ell(gb, s0, V(w * 0.55, h * 0.9, d * 0.35), q, 8, 5);
  smallTube(gb, s0, s0.clone().add(V(0, -spDrop, -spLen).applyQuaternion(q)), w * 0.3, w * 0.2, 5);
  for (const s of [1, -1]) smallTube(gb, s0, s0.clone().add(V(s * w * 1.5, 0, -d * 0.3).applyQuaternion(q)), w * 0.26, w * 0.2, 5);
}

function buildSkull() {
  const d = newDef('skull', 'Череп'); d.mass = 1.1;
  const C = V(0, 1.656, -0.014), eyes = [V(0.032, 1.632, 0.078), V(-0.032, 1.632, 0.078)], tmp = new THREE.Vector3();
  ell(d.gb, C, V(0.071, 0.086, 0.098), null, 40, 30, (o, u, v, ao) => {
    if (o.z < -0.02) o.z *= 1 + 0.09 * smooth(-0.045, 0.03, o.y);
    if (o.y < -0.035) { const k = smooth(-0.035, -0.086, o.y); o.x *= 1 - 0.2 * k; if (o.z > 0) o.z *= 1 - 0.12 * k; }
    tmp.copy(o).add(C);
    for (const e of eyes) {
      const dd = Math.hypot((tmp.x - e.x) / 1.08, (tmp.y - e.y) * 1.15);
      if (o.z > 0.03 && dd < 0.021) { const k = smooth(0.021, 0.004, dd); o.multiplyScalar(1 - 0.36 * k); ao.v = Math.min(ao.v, 1 - 0.96 * k); }
      else if (o.z > 0.03 && dd < 0.026 && tmp.y > e.y) o.multiplyScalar(1.015);
    }
    const nd = Math.hypot(tmp.x / 0.0105, (tmp.y - 1.598) / (tmp.y > 1.598 ? 0.016 : 0.011));
    if (o.z > 0.03 && nd < 1) { const k = smooth(1, 0.2, nd); o.multiplyScalar(1 - 0.22 * k); ao.v = Math.min(ao.v, 1 - 0.95 * k); }
    if (tmp.y < 1.62 && tmp.y > 1.575 && Math.abs(o.x) > 0.045 && o.z < 0.035 && o.z > -0.03) { o.x *= 0.93; ao.v = Math.min(ao.v, 0.75); }
  });
  ell(d.gb, V(0, 1.578, 0.05), V(0.035, 0.024, 0.034), null, 14, 8, (o, u, v, ao) => { if (o.z > 0.02 && o.y > 0.006 && Math.abs(o.x) < 0.011) { o.z *= 0.6; ao.v = 0.15; } });
  for (let k = 0; k < 14; k++) {
    const ph = lerp(-1.3, 1.3, k / 13), x = 0.03 * Math.sin(ph), z = 0.043 + 0.036 * Math.cos(ph);
    ell(d.gb, V(x, 1.553, z), V(0.0042, 0.0068, 0.0046), eul(0, ph, 0), 6, 4);
  }
  for (const s of [1, -1]) {
    ell(d.gb, P(s, 0.048, 1.607, 0.058), V(0.014, 0.011, 0.012), null, 8, 6);
    smallTube(d.gb, P(s, 0.055, 1.603, 0.046), P(s, 0.069, 1.6, -0.008), 0.0055, 0.005, 6);
    ell(d.gb, P(s, 0.054, 1.585, -0.036), V(0.008, 0.013, 0.008), null, 8, 5);
  }
  d.cols.push(sphCol(C, 0.088));
  return d;
}
function buildJaw() {
  const d = newDef('jaw', 'Нижняя челюсть'); d.mass = 0.2;
  const body = tubeCurve((u, o) => { const ph = lerp(-Math.PI / 2, Math.PI / 2, u); return o.set(0.047 * Math.sin(ph), 1.528 + 0.014 * Math.abs(Math.sin(ph)), -0.008 + 0.077 * Math.cos(ph)); },
    secEllipse(() => 1, 0.011, 0.0048), { ref: Y_UP, nu: 8 });
  addTubeSurface(d.gb, body, () => 0, () => 1, 8, 24);
  ell(d.gb, V(0, 1.521, 0.066), V(0.014, 0.01, 0.008), null, 8, 5);
  for (const s of [1, -1]) {
    smallTube(d.gb, P(s, 0.047, 1.536, -0.006), P(s, 0.05, 1.592, -0.022), 0.008, 0.0055, 6);
    ell(d.gb, P(s, 0.05, 1.594, -0.022), V(0.009, 0.005, 0.006), null, 8, 5);
    smallTube(d.gb, P(s, 0.046, 1.55, 0.0), P(s, 0.043, 1.584, 0.012), 0.005, 0.003, 5);
    ell(d.gb, P(s, 0.048, 1.536, -0.008), V(0.006, 0.01, 0.009), null, 8, 5);
  }
  for (let k = 0; k < 14; k++) {
    const ph = lerp(-1.25, 1.25, k / 13), x = 0.028 * Math.sin(ph), z = 0.04 + 0.032 * Math.cos(ph);
    ell(d.gb, V(x, 1.542, z), V(0.0039, 0.0062, 0.0042), eul(0, ph, 0), 6, 4);
  }
  d.cols.push(boxCol(V(0, 1.542, 0.032), [0.042, 0.016, 0.036]));
  return d;
}

function ribDims(i) {
  const a = [0.058, 0.086, 0.104, 0.117, 0.127, 0.134, 0.139, 0.141, 0.139, 0.133, 0.122, 0.11][i];
  const drop = [0.035, 0.06, 0.075, 0.085, 0.09, 0.095, 0.1, 0.1, 0.098, 0.09, 0.06, 0.04][i];
  const yb = 1.434 - i * 0.0286, zb = spineAt(yb).p.z + 0.006, yf = yb - drop;
  const zf = 0.088 + (1.405 - yf) * 0.2, b = (zf - zb) / 2, zc = (zf + zb) / 2;
  const th1 = i <= 6 ? 0.24 : [0.62, 0.78, 0.95, 1.5, 1.85][i - 7];
  return { a, drop, yb, zb, yf, zf, b, zc, th1, th0: Math.PI - Math.asin(0.022 / a) };
}
function ribTube(i, s) {
  const R = ribDims(i);
  const fn = (u, o) => { const th = lerp(R.th0, R.th1, u); const k = Math.pow((Math.PI - th) / Math.PI, 1.25);
    return o.set(s * R.a * Math.sin(th), R.yb - R.drop * k, R.zc + R.b * Math.cos(th) - 0.012 * Math.pow(Math.sin(th), 8)); };
  return tubeCurve(fn, secEllipse((u) => 1 - 0.25 * Math.pow(u, 3), 0.0068, 0.0027), { ref: Y_UP, nu: 8, nv: 16 });
}
function buildThorax() {
  const d = newDef('thorax', 'Грудная клетка'); d.mass = 2.0;
  for (let i = 0; i < 7; i++) vertebra(d.gb, 1.535 - i * 0.0152, 0.011, 0.0052, 0.009, 0.014 + i * 0.002, 0.006);
  for (let i = 0; i < 12; i++) vertebra(d.gb, 1.43 - i * 0.0286, lerp(0.012, 0.017, i / 11), 0.0105, lerp(0.011, 0.014, i / 11), 0.03, 0.018);
  ell(d.gb, V(0, 1.395, 0.089), V(0.024, 0.02, 0.0075), eul(-0.2, 0, 0), 12, 8);
  ell(d.gb, V(0, 1.302, 0.106), V(0.016, 0.068, 0.0075), eul(-0.18, 0, 0), 12, 10);
  ell(d.gb, V(0, 1.226, 0.118), V(0.008, 0.014, 0.004), null, 8, 5);
  const BREAK = { 5: true, 6: true };
  for (const s of [1, -1]) {
    for (let i = 0; i < 12; i++) {
      const tube = ribTube(i, s), R = ribDims(i);
      if (BREAK[i]) {
        const rd = newDef('rib' + i + (s > 0 ? 'L' : 'R'), 'Ребро'); rd.mass = 0.06; rd.tubes.push(Object.assign(tube, { tA: 0, tB: 1 })); rd.sites = [0.45, 0.62];
        d.subs.push(rd);
      } else addTubeSurface(d.gb, tube, () => 0, () => 1, 8, 16), addEndCap(d.gb, tube, 1, 1, 8);
      const end = new THREE.Vector3(); tube.center(1, end);
      if (i <= 6) smallTube(d.gb, end, P(s, 0.016, 1.405 - i * 0.027, 0.09 + i * 0.0045), 0.0052, 0.0045, 6, Y_UP);
      else if (i <= 9) smallTube(d.gb, end, P(s, 0.04 + 0.012 * (i - 7), 1.23 + 0.006 * (i - 7), 0.106), 0.0048, 0.004, 6, Y_UP);
    }
    const cl = tubeCurve((u, o) => o.set(s * lerp(0.02, 0.165, u), lerp(1.432, 1.452, u) + 0.006 * Math.sin(Math.PI * u), lerp(0.088, -0.008, u) + 0.016 * Math.sin(TAU * u)),
      secEllipse((u) => 0.0062 * (1 + 0.5 * Math.pow(Math.abs(2 * u - 1), 6))), { nu: 8 });
    addTubeSurface(d.gb, cl, () => 0, () => 1, 8, 12); addEndCap(d.gb, cl, 0, -1, 8); addEndCap(d.gb, cl, 1, 1, 8);
    ell(d.gb, P(s, 0.097, 1.335, -0.09), V(0.046, 0.072, 0.0065), mq(eul(0.12, -0.46, 0), s), 16, 12, (o) => { o.x *= 0.28 + 0.72 * smooth(-1.1, 0.7, o.y / 0.072); });
    smallTube(d.gb, P(s, 0.062, 1.372, -0.104), P(s, 0.158, 1.44, -0.047), 0.0042, 0.0062, 6);
    ell(d.gb, P(s, 0.163, 1.448, -0.032), V(0.016, 0.006, 0.013), null, 10, 6);
    ell(d.gb, P(s, 0.148, 1.416, -0.034), V(0.007, 0.016, 0.012), null, 8, 6);
    smallTube(d.gb, P(s, 0.135, 1.425, -0.04), P(s, 0.145, 1.42, 0.0), 0.0045, 0.0035, 5);
  }
  d.cols.push(boxCol(V(0, 1.272, 0.012), [0.132, 0.158, 0.094]), boxCol(V(0, 1.47, -0.026), [0.02, 0.045, 0.02]));
  return d;
}
function buildLumbar() {
  const d = newDef('lumbar', 'Поясница'); d.mass = 0.55;
  for (let i = 0; i < 5; i++) vertebra(d.gb, 1.093 - i * 0.026, lerp(0.018, 0.022, i / 4), 0.0108, lerp(0.015, 0.017, i / 4), 0.024, 0.006);
  d.cols.push(boxCol(V(0, 1.04, -0.045), [0.028, 0.052, 0.03]));
  return d;
}
function buildPelvis() {
  const d = newDef('pelvis', 'Таз'); d.mass = 1.1;
  ell(d.gb, V(0, 0.93, -0.062), V(0.046, 0.06, 0.018), eul(-0.45, 0, 0), 16, 12, (o, u, v, ao) => {
    o.x *= 0.4 + 0.6 * smooth(-1, 0.8, o.y / 0.06);
    for (let r = 0; r < 4; r++) for (const s of [1, -1]) { const dd = Math.hypot(o.x - s * 0.017 * (1 - r * 0.12), o.y - (0.035 - r * 0.02)); if (dd < 0.0055 && o.z > 0) ao.v = Math.min(ao.v, 0.25 + 0.75 * dd / 0.0055); }
  });
  smallTube(d.gb, V(0, 0.874, -0.08), V(0, 0.845, -0.066), 0.007, 0.003, 6);
  for (const s of [1, -1]) {
    ell(d.gb, P(s, 0.104, 0.985, -0.006), V(0.072, 0.058, 0.011), mq(eul(0.18, -0.98, 0.25), s), 20, 14, (o) => { o.z += 0.014 * (1 - Math.pow(o.x / 0.072, 2)) * (1 - Math.pow(o.y / 0.058, 2)); if (o.y > 0.04) o.z *= 1.6; });
    ell(d.gb, P(s, 0.088, 0.928, 0.002), V(0.026, 0.032, 0.026), null, 12, 8);
    const c = P(s, 0.066, 0.868, 0.03), nrm = P(s, 0.6, 0, 0.8).normalize(), e2 = new THREE.Vector3().crossVectors(nrm, Y_UP).normalize();
    const ring = tubeCurve((u, o) => o.copy(c).addScaledVector(Y_UP, 0.024 * Math.cos(u * TAU)).addScaledVector(e2, 0.017 * Math.sin(u * TAU)), secEllipse(() => 0.0075), { nu: 7 });
    ring.noCap = true; addTubeSurface(d.gb, ring, () => 0, () => 1, 7, 22);
    smallTube(d.gb, P(s, 0.074, 0.897, 0.032), V(s * 0.008, 0.874, 0.058), 0.008, 0.009, 7);
    const ac = P(s, 0.091, 0.905, 0.006), an = P(s, 1, -0.45, 0.35).normalize(), a2 = new THREE.Vector3().crossVectors(an, Y_UP).normalize(), a3 = new THREE.Vector3().crossVectors(an, a2);
    const sock = tubeCurve((u, o) => o.copy(ac).addScaledVector(an, 0.006).addScaledVector(a2, 0.023 * Math.cos(u * TAU)).addScaledVector(a3, 0.023 * Math.sin(u * TAU)), secEllipse(() => 0.0065), { nu: 6 });
    sock.noCap = true; addTubeSurface(d.gb, sock, () => 0, () => 1, 6, 18);
  }
  d.cols.push(boxCol(V(0, 0.945, -0.012), [0.145, 0.065, 0.075]));
  return d;
}

function longBone(id, name, mass, tubes, orns) {
  const d = newDef(id, name); d.mass = mass; d.sites = LONG_SITES.slice();
  tubes.forEach((t) => d.tubes.push(t)); orns.forEach((o) => d.orns.push(o));
  return d;
}
function buildHumerus(s) {
  const shaft = tubeLine(P(s, 0.183, 1.4, -0.026), P(s, 0.214, 1.128, -0.034), secEllipse(boneProfile(0.0105, 0.6, 1.3, 5, 7), 1, 0.85));
  return longBone('humerus' + s, 'Плечевая кость', 0.4, [shaft], [
    orn(-0.06, ellG(P(s, 0.171, 1.418, -0.03), V(0.022, 0.022, 0.021), null, 14, 10), [sphCol(P(s, 0.172, 1.416, -0.03), 0.02)]),
    orn(-0.05, ellG(P(s, 0.19, 1.423, -0.018), V(0.012, 0.016, 0.012))),
    orn(1.05, ellG(P(s, 0.214, 1.118, -0.034), V(0.028, 0.011, 0.014), null, 12, 8)),
    orn(1.06, ellG(P(s, 0.21, 1.11, -0.027), V(0.017, 0.011, 0.012)))]);
}
function buildForearm(s) {
  const ulna = tubeLine(P(s, 0.206, 1.112, -0.046), P(s, 0.229, 0.868, -0.016), secEllipse(boneProfile(0.0058, 1.4, 0.6, 4, 6)), { colScale: 1.9 });
  const radius = tubeLine(P(s, 0.233, 1.103, -0.024), P(s, 0.258, 0.864, -0.006), secEllipse(boneProfile(0.006, 0.4, 1.5, 6, 5)), { bow: 0.008, bowDir: P(s, 1, 0, 0) });
  radius.noCol = true;
  return longBone('forearm' + s, 'Предплечье', 0.32, [ulna, radius], [
    orn(-0.04, ellG(P(s, 0.205, 1.121, -0.05), V(0.011, 0.015, 0.01))),
    orn(-0.03, ellG(P(s, 0.233, 1.105, -0.024), V(0.0105, 0.005, 0.0105))),
    orn(1.04, ellG(P(s, 0.229, 0.864, -0.016), V(0.006, 0.007, 0.006)))]);
}
function buildHand(s) {
  const d = newDef('hand' + s, 'Кисть'); d.mass = 0.15;
  for (let k = 0; k < 8; k++) ell(d.gb, P(s, 0.231 + (k % 4) * 0.0085, 0.85 - Math.floor(k / 4) * 0.012, -0.006 + (k % 2) * 0.003), V(0.0055, 0.0055, 0.006), null, 7, 5);
  const fingers = [[0.257, 0.262, [0.04, 0.024, 0.018]], [0.246, 0.246, [0.045, 0.028, 0.02]], [0.235, 0.231, [0.042, 0.026, 0.019]], [0.225, 0.216, [0.033, 0.02, 0.016]]];
  for (const [xb, xh, L] of fingers) {
    let a = P(s, xb, 0.832, -0.006), b = P(s, xh, 0.772, 0.0);
    smallTube(d.gb, a, b, 0.0042, 0.0048, 6); ell(d.gb, b, V(0.0052, 0.005, 0.0052), null, 7, 5);
    let dir = b.clone().sub(a).normalize();
    for (let j = 0; j < 3; j++) {
      dir.applyAxisAngle(V(1, 0, 0), -0.16).normalize();
      const c = b.clone().addScaledVector(dir, L[j]); smallTube(d.gb, b, c, 0.0042 - j * 0.0008, 0.0036 - j * 0.0008, 6);
      if (j < 2) ell(d.gb, c, V(0.0042 - j * 0.0007, 0.004, 0.0042), null, 6, 4); else ell(d.gb, c, V(0.003, 0.0035, 0.0028), null, 6, 4);
      b = c;
    }
  }
  let a = P(s, 0.262, 0.84, 0.002), b = P(s, 0.283, 0.802, 0.02);
  smallTube(d.gb, a, b, 0.0048, 0.005, 6); ell(d.gb, b, V(0.0055, 0.0052, 0.0055), null, 7, 5);
  let c = b.clone().add(P(s, 0.008, -0.027, 0.012)); smallTube(d.gb, b, c, 0.0048, 0.0042, 6); ell(d.gb, c, V(0.0045, 0.0042, 0.0045), null, 6, 4);
  const e = c.clone().add(P(s, 0.004, -0.02, 0.011)); smallTube(d.gb, c, e, 0.0042, 0.0032, 6);
  d.cols.push(boxCol(P(s, 0.247, 0.795, 0.002), [0.034, 0.066, 0.016]));
  return d;
}
function buildFemur(s) {
  const shaft = tubeLine(P(s, 0.124, 0.872, 0.0), P(s, 0.086, 0.493, 0.01), secEllipse(boneProfile(0.0135, 0.55, 1.35, 5, 7)), { bow: 0.012, bowDir: V(0, 0, 1) });
  return longBone('femur' + s, 'Бедренная кость', 0.8, [shaft], [
    orn(-0.08, ellG(P(s, 0.089, 0.906, 0.005), V(0.023, 0.023, 0.023), null, 14, 10), [sphCol(P(s, 0.09, 0.905, 0.005), 0.021)]),
    orn(-0.07, (() => { const g = new GB(); smallTube(g, P(s, 0.092, 0.9, 0.004), P(s, 0.126, 0.876, 0.0), 0.012, 0.015, 9); return g; })()),
    orn(-0.06, ellG(P(s, 0.136, 0.886, -0.012), V(0.019, 0.028, 0.02), null, 10, 7)),
    orn(-0.03, ellG(P(s, 0.112, 0.845, -0.012), V(0.008, 0.009, 0.008))),
    orn(1.04, ellG(P(s, 0.065, 0.476, 0.002), V(0.019, 0.022, 0.027), null, 10, 8)),
    orn(1.04, ellG(P(s, 0.105, 0.476, 0.002), V(0.019, 0.022, 0.027), null, 10, 8), [sphCol(P(s, 0.085, 0.478, 0.004), 0.03)]),
    orn(1.05, ellG(P(s, 0.086, 0.493, 0.043), V(0.018, 0.022, 0.008), null, 10, 7))]);
}
function buildShin(s) {
  const tib = tubeLine(P(s, 0.082, 0.458, 0.008), P(s, 0.072, 0.078, 0.0), secEllipse(boneProfile(0.0118, 1.5, 0.7, 5, 6), 1, 1, (u, th) => 0.15 * Math.cos(3 * th)), { colScale: 1.25 });
  const fib = tubeLine(P(s, 0.114, 0.436, -0.014), P(s, 0.112, 0.072, -0.012), secEllipse(boneProfile(0.0055, 0.6, 0.8, 6, 6)));
  fib.noCol = true;
  return longBone('shin' + s, 'Голень', 0.6, [tib, fib], [
    orn(-0.03, ellG(P(s, 0.084, 0.458, 0.005), V(0.038, 0.011, 0.028), null, 14, 7)),
    orn(-0.02, ellG(P(s, 0.083, 0.42, 0.026), V(0.008, 0.012, 0.006))),
    orn(1.03, ellG(P(s, 0.068, 0.072, 0.0), V(0.009, 0.012, 0.009))),
    orn(1.03, ellG(P(s, 0.116, 0.066, -0.012), V(0.0075, 0.012, 0.008)))]);
}
function buildFoot(s) {
  const d = newDef('foot' + s, 'Стопа'); d.mass = 0.25;
  ell(d.gb, P(s, 0.088, 0.058, 0.0), V(0.017, 0.013, 0.024), null, 10, 7);
  ell(d.gb, P(s, 0.09, 0.034, -0.036), V(0.017, 0.021, 0.034), eul(0.35, 0, 0), 12, 8);
  ell(d.gb, P(s, 0.074, 0.045, 0.03), V(0.012, 0.01, 0.009));
  ell(d.gb, P(s, 0.104, 0.03, 0.024), V(0.012, 0.011, 0.014));
  for (let k = 0; k < 3; k++) ell(d.gb, P(s, 0.062 + k * 0.013, 0.036, 0.05), V(0.0065, 0.009, 0.011));
  const T = [[0.062, 0.058, 0.0068, [0.03, 0.024]], [0.077, 0.074, 0.0045, [0.019, 0.012, 0.01]], [0.089, 0.089, 0.0043, [0.017, 0.011, 0.009]], [0.1, 0.103, 0.0041, [0.015, 0.01, 0.008]], [0.11, 0.117, 0.004, [0.013, 0.009, 0.007]]];
  T.forEach(([xb, xh, r, L], k) => {
    let a = P(s, xb, 0.034, 0.058 + k * 0.004), b = P(s, xh, 0.012, 0.135 - k * 0.011);
    smallTube(d.gb, a, b, r, r * 0.95, 6); ell(d.gb, b, V(r * 1.15, r * 1.1, r * 1.1), null, 7, 5);
    for (let j = 0; j < L.length; j++) { const c = b.clone().add(V(0, -0.002 - j * 0.0015, L[j])); smallTube(d.gb, b, c, r * (0.9 - j * 0.12), r * (0.8 - j * 0.12), 5); b = c; }
    ell(d.gb, b, V(r * 0.8, r * 0.6, r * 0.7), null, 6, 4);
  });
  d.cols.push(boxCol(P(s, 0.09, 0.036, 0.055), [0.035, 0.028, 0.115]));
  return d;
}

let SKEL_CACHE = null;
// Joint list: pivots are shared definition-space points; axis is the hinge or cone axis; k is the mounted posture spring.
function skeletonDefs() {
  if (SKEL_CACHE) return SKEL_CACHE;
  const defs = { skull: buildSkull(), jaw: buildJaw(), thorax: buildThorax(), lumbar: buildLumbar(), pelvis: buildPelvis() };
  const joints = [
    { a: 'thorax', b: 'skull', type: 'cone', pivot: V(0, 1.545, -0.022), axis: V(0, 1, 0), angle: 0.45, twist: 0.6, k: 30 },
    { a: 'skull', b: 'jaw', type: 'hinge', pivot: V(0, 1.594, -0.02), axis: V(1, 0, 0), lim: [-0.02, 0.4], k: 6 },
    { a: 'lumbar', b: 'thorax', type: 'cone', pivot: V(0, 1.106, -0.05), axis: V(0, 1, 0), angle: 0.32, twist: 0.3, k: 90 },
    { a: 'pelvis', b: 'lumbar', type: 'cone', pivot: V(0, 0.99, -0.04), axis: V(0, 1, 0), angle: 0.28, twist: 0.25, k: 110 }
  ];
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R';
    defs['humerus' + S] = buildHumerus(s); defs['forearm' + S] = buildForearm(s); defs['hand' + S] = buildHand(s);
    defs['femur' + S] = buildFemur(s); defs['shin' + S] = buildShin(s); defs['foot' + S] = buildFoot(s);
    const dir = (a, b) => b.clone().sub(a).normalize(), hinge = (d) => new THREE.Vector3().crossVectors(V(0, 0, 1), d).normalize().multiplyScalar(s);
    const armD = dir(P(s, 0.183, 1.4, -0.026), P(s, 0.214, 1.128, -0.034)), legD = dir(P(s, 0.124, 0.872, 0), P(s, 0.086, 0.493, 0.01));
    joints.push(
      { a: 'thorax', b: 'humerus' + S, type: 'cone', pivot: P(s, 0.171, 1.418, -0.03), axis: armD, angle: 1.35, twist: 0.9, k: 6 },
      { a: 'humerus' + S, b: 'forearm' + S, type: 'hinge', pivot: P(s, 0.214, 1.114, -0.032), axis: hinge(armD).multiplyScalar(s), lim: [-2.4, 0.03], k: 3 },
      { a: 'forearm' + S, b: 'hand' + S, type: 'cone', pivot: P(s, 0.244, 0.857, -0.008), axis: V(0, -1, 0), angle: 0.75, twist: 0.35, k: 1.5 },
      { a: 'pelvis', b: 'femur' + S, type: 'cone', pivot: P(s, 0.089, 0.906, 0.005), axis: legD, angle: 1.0, twist: 0.5, k: 40 },
      { a: 'femur' + S, b: 'shin' + S, type: 'hinge', pivot: P(s, 0.085, 0.47, 0.006), axis: hinge(legD).multiplyScalar(s), lim: [-0.03, 2.3], k: 30 },
      { a: 'shin' + S, b: 'foot' + S, type: 'cone', pivot: P(s, 0.088, 0.064, 0.0), axis: V(0, -1, 0), angle: 0.5, twist: 0.2, k: 12 });
  }
  for (const k in defs) defs[k].id = k;
  for (const sub of defs.thorax.subs) defs[sub.id] = sub;
  // Breakable ribs are separate bodies welded to the thorax at their vertebral end; after a fracture the weld
  // follows whichever fragment still contains the pivot, and the other piece falls free.
  for (const sub of defs.thorax.subs) { sub.isRib = true; const c = new THREE.Vector3(); sub.tubes[0].center(0.02, c); joints.push({ a: 'thorax', b: sub.id, type: 'lock', pivot: c }); }
  const STR = { humerus: [3.2, 0.26], forearm: [2.4, 0.24], femur: [5.5, 0.28], shin: [4.6, 0.27], rib: [1.0, 0.32] };
  for (const k in defs) { const key = Object.keys(STR).find((p) => k.startsWith(p)); if (key) { defs[k].breakE = STR[key][0]; defs[k].bendAng = STR[key][1]; } }
  SKEL_CACHE = { defs, joints };
  return SKEL_CACHE;
}
