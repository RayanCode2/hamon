// ===== geometry helpers =====

// Loft a rounded (super-elliptic) cross-section along a path given by frameAt(a) -> {p, t, w, h}
function makeLoft(THREE, frameAt) {
  const V3 = THREE.Vector3;
  return function loft(o) {
    const nR = o.nR || 56;
    const aList = o.aList || Array.from({ length: o.nS + 1 }, (_, i) => o.a0 + (o.a1 - o.a0) * i / o.nS);
    const nS = aList.length - 1;
    const aSpan = (aList[nS] - aList[0]) || 1;
    const pos = [], uvs = [], idx = [], frames = [], secs = [];
    let arcT = null;                                        // u by true arc length (square sections would stretch the texture otherwise)
    const arcOf = (sec, e, j) => {
      if (!arcT) { arcT = [0]; let px = sec.rw, py = 0; for (let q = 1; q <= nR; q++) { const th = q / nR * Math.PI * 2, c = Math.cos(th), s = Math.sin(th), x = sec.rw * Math.sign(c) * Math.pow(Math.abs(c), e), y = sec.rh * Math.sign(s) * Math.pow(Math.abs(s), e); arcT.push(arcT[q - 1] + Math.hypot(x - px, y - py)); px = x; py = y; } const l = arcT[nR]; arcT = arcT.map((v) => v / l); }
      return arcT[j];
    };
    for (let i = 0; i <= nS; i++) {
      const a = aList[i], f = frameAt(a), sec = o.section(a);
      frames.push(f); secs.push(sec);
      const e = 2 / (sec.n || 2);
      for (let j = 0; j <= nR; j++) {
        const th = j / nR * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
        const fl = sec.fl ? 1 + sec.fl * (Math.abs(Math.cos(sec.fn * th * 0.5)) - 1) : 1;   // filed notches around the rim
        const x = fl * Math.sign(c) * Math.pow(Math.abs(c), e), y = fl * Math.sign(s) * Math.pow(Math.abs(s), e);
        let w = (sec.ow || 0) + sec.rw * x, h = (sec.oh || 0) + sec.rh * y;
        if (o.disp) { const nx = Math.sign(x) * Math.pow(Math.abs(x), (sec.n || 2) - 1) / sec.rw, ny = Math.sign(y) * Math.pow(Math.abs(y), (sec.n || 2) - 1) / sec.rh, nl = Math.hypot(nx, ny) || 1, dd = o.disp(arcOf(sec, e, j), (a - aList[0]) / aSpan * (o.vRep || 1)); w += nx / nl * dd; h += ny / nl * dd; }
        pos.push(f.p.x + f.w.x * w + f.h.x * h, f.p.y + f.w.y * w + f.h.y * h, f.p.z + f.w.z * w + f.h.z * h);
        uvs.push((o.arcU ? arcOf(sec, e, j) : j / nR) * (o.uRep || 1), (a - aList[0]) / aSpan * (o.vRep || 1));
      }
    }
    const row = nR + 1;
    for (let i = 0; i < nS; i++) for (let j = 0; j < nR; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const P = (k) => new V3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
    function windingDot(ia, ib, ic, ref) {
      const pa = P(ia), pb = P(ib), pc = P(ic);
      const n = new V3().crossVectors(pb.clone().sub(pa), pc.clone().sub(pa));
      return n.dot(ref);
    }
    // make the side wall face outward
    {
      const im = Math.max(0, Math.min(nS - 1, nS >> 1));
      const f = frames[im], sec = secs[im];
      const ctr = f.p.clone().addScaledVector(f.w, sec.ow || 0).addScaledVector(f.h, sec.oh || 0);
      const a = im * row, outward = P(a).sub(ctr);
      if (windingDot(a, a + row, a + 1, outward) < 0) for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
    }
    function cap(i, sign) {
      const f = frames[i], sec = secs[i];
      const ctr = f.p.clone().addScaledVector(f.w, sec.ow || 0).addScaledVector(f.h, sec.oh || 0);
      const base = pos.length / 3;
      pos.push(ctr.x, ctr.y, ctr.z); uvs.push(0.5, 0.5);
      for (let j = 0; j <= nR; j++) { const k = i * row + j; pos.push(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]); uvs.push(uvs[k * 2], uvs[k * 2 + 1]); }
      const start = idx.length;
      for (let j = 0; j < nR; j++) idx.push(base, base + 1 + j, base + 2 + j);
      const want = f.t.clone().multiplyScalar(sign);
      if (windingDot(base, base + 1, base + 2, want) < 0) for (let k = start; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
    }
    if (o.capStart) cap(0, -1);
    if (o.capEnd) cap(nS, 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // weld the seam normals
    const nrm = geo.attributes.normal;
    for (let i = 0; i <= nS; i++) {
      const k0 = i * row, k1 = i * row + nR;
      const x = nrm.getX(k0) + nrm.getX(k1), y = nrm.getY(k0) + nrm.getY(k1), z = nrm.getZ(k0) + nrm.getZ(k1);
      const l = Math.hypot(x, y, z) || 1;
      nrm.setXYZ(k0, x / l, y / l, z / l); nrm.setXYZ(k1, x / l, y / l, z / l);
    }
    return geo;
  };
}

// Round-edged weight function: 0 at both ends, 1 across the middle (for domes / end caps)
function domeFactor(x, x0, x1, rEnd0, rEnd1) {
  // returns radius multiplier: elliptical roll-off over rEnd0 at x0 end and rEnd1 at x1 end
  let f = 1;
  if (rEnd0 > 0 && x < x0 + rEnd0) { const q = 1 - (x - x0) / rEnd0; f = Math.min(f, Math.sqrt(Math.max(0, 1 - q * q))); }
  if (rEnd1 > 0 && x > x1 - rEnd1) { const q = 1 - (x1 - x) / rEnd1; f = Math.min(f, Math.sqrt(Math.max(0, 1 - q * q))); }
  return f;
}
// denser sample list near the ends of a range (for dome end caps)
function denseList(a0, a1, n, roll0, roll1, extra) {
  const s = new Set();
  for (let i = 0; i <= n; i++) s.add(a0 + (a1 - a0) * i / n);
  extra = extra || 14;
  for (let i = 0; i <= extra; i++) {
    const q = i / extra;
    if (roll0 > 0) s.add(a0 + roll0 * (1 - Math.cos(q * Math.PI / 2)));       // clusters toward a0
    if (roll1 > 0) s.add(a1 - roll1 * (1 - Math.cos(q * Math.PI / 2)));
  }
  return Array.from(s).sort((x, y) => x - y);
}

// ---------- tsuba: forged iron plate, hitsu-ana on both sides of the seat, cherry blossoms pierced through the plate ----------
// openings as [x, y, r, rot] in units of R (shared with the texture, which carves their borders)
const TSUBA_FLOWERS = [[0.655, 0.400, 0.165, 0.3], [-0.700, 0.300, 0.150, 1.1], [0.560, -0.545, 0.150, 2.0], [-0.545, -0.560, 0.170, 0.7], [0.800, -0.060, 0.090, 0.9], [-0.830, -0.110, 0.085, 0.2]];
function flowerR(a) {                                       // a five-petalled cherry blossom, notched petal tips; 0..1
  const q = ((a / (Math.PI * 2) * 5) % 1 + 1) % 1, x = Math.abs(q - 0.5) * 2;      // x: 0 at the middle of a petal, 1 between two petals
  return 0.42 + 0.58 * Math.pow(Math.max(0, 1 - x * x), 0.62) - 0.13 * Math.exp(-Math.pow(x / 0.13, 2));
}
function hitsuPt(sgn, u) {                                  // the kidney-shaped openings for the kozuka / kogai
  const a = u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
  const w = 0.235, hh = 0.105, cy = 0.560;
  const x = w * Math.sign(c) * Math.pow(Math.abs(c), 0.8), y = hh * Math.sign(s) * Math.pow(Math.abs(s), 0.8);
  return [x, sgn * (cy + y - 0.9 * x * x + (s > 0 ? 0.03 * Math.cos(x / w * Math.PI * 1.5) : 0))];
}
function buildTsubaGeometry(THREE, R, depth) {
  const bT = 0.0017, bS = 0.0011, core = depth - 2 * bT;
  const shape = new THREE.Shape(), NO = 260;
  for (let q = 0; q < NO; q++) {                            // the outline is hand-forged: a hair away from a true circle
    const a = q / NO * Math.PI * 2, r = R * (1 + 0.0035 * Math.sin(a * 3 + 0.6) + 0.0022 * Math.sin(a * 7 + 2.0) + 0.0012 * Math.sin(a * 17));
    if (q === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r); else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  const poly = (pts) => { const h = new THREE.Path(); pts.forEach(([x, y], i) => (i ? h.lineTo(x * R, y * R) : h.moveTo(x * R, y * R))); h.closePath(); shape.holes.push(h); };
  for (const [fx, fy, fr, ro] of TSUBA_FLOWERS) { const p = [], n = 90; for (let q = 0; q < n; q++) { const a = q / n * Math.PI * 2, r = fr * flowerR(a); p.push([fx + Math.cos(a + ro) * r, fy + Math.sin(a + ro) * r]); } poly(p); }
  for (const sg of [1, -1]) { const p = []; for (let q = 0; q < 72; q++) p.push(hitsuPt(sg, q / 72)); poly(p); }
  const sw = 0.0105 / R, sh = 0.0035 / R;
  poly([[-sw, -sh], [sw, -sh], [sw, sh], [-sw, sh]]);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: core, bevelEnabled: true, bevelThickness: bT, bevelSize: bS, bevelOffset: -bS, bevelSegments: 6, curveSegments: 8 });
  geo.translate(0, 0, bT);
  // smooth normals across the rounded edges (extrusions come out faceted), and arc-length UVs on the side walls
  const pos = geo.attributes.position, uv = geo.attributes.uv, N = pos.count, fn = new Float32Array(N), nr = new Float32Array(N * 3), map = new Map();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3();
  const FN = new Float32Array(N);                           // xyz per face
  for (let i = 0; i < N; i += 3) {
    A.fromBufferAttribute(pos, i); B.fromBufferAttribute(pos, i + 1).sub(A); D.fromBufferAttribute(pos, i + 2).sub(A); B.cross(D);
    FN[i] = B.x; FN[i + 1] = B.y; FN[i + 2] = B.z;
    for (let k = 0; k < 3; k++) { const v = i + k, key = Math.round(pos.getX(v) * 2e6) + ',' + Math.round(pos.getY(v) * 2e6) + ',' + Math.round(pos.getZ(v) * 2e6); let l = map.get(key); if (!l) map.set(key, l = []); l.push(i); fn[v] = 0; }
  }
  for (let i = 0; i < N; i += 3) {
    const l0 = Math.hypot(FN[i], FN[i + 1], FN[i + 2]) || 1;
    for (let k = 0; k < 3; k++) {
      const v = i + k, key = Math.round(pos.getX(v) * 2e6) + ',' + Math.round(pos.getY(v) * 2e6) + ',' + Math.round(pos.getZ(v) * 2e6);
      let x = 0, y = 0, z = 0;
      for (const j of map.get(key)) { const l1 = Math.hypot(FN[j], FN[j + 1], FN[j + 2]) || 1; if ((FN[i] * FN[j] + FN[i + 1] * FN[j + 1] + FN[i + 2] * FN[j + 2]) / (l0 * l1) > 0.72) { x += FN[j]; y += FN[j + 1]; z += FN[j + 2]; } }
      const l = Math.hypot(x, y, z) || 1; nr[v * 3] = x / l; nr[v * 3 + 1] = y / l; nr[v * 3 + 2] = z / l;
    }
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(nr, 3));
  for (const gr of geo.groups) {
    if (gr.materialIndex !== 1) continue;
    for (let i = gr.start; i < gr.start + gr.count; i += 3) {
      const u = [0, 1, 2].map((k) => Math.atan2(pos.getY(i + k), pos.getX(i + k)) / (Math.PI * 2));
      if (Math.max(...u) - Math.min(...u) > 0.5) for (let k = 0; k < 3; k++) if (u[k] < 0) u[k] += 1;
      for (let k = 0; k < 3; k++) uv.setXY(i + k, u[k] * 9, pos.getZ(i + k) / 0.030 + Math.hypot(pos.getX(i + k), pos.getY(i + k)) / 0.030);
    }
  }
  return geo;
}
