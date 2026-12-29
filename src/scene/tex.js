// ===== procedural PBR texture sets =====

// ---------- Blade: hira (flat) with hada grain, hamon (yakiba), nie, and a horimono wave panel ----------
function hamonLine(u) {
  // v position (0 = cutting edge, 1 = shinogi ridge) of the temper line; u: 0 tip -> 1 base
  const TAU = Math.PI * 2;
  let v = 0.205 + 0.03 * Math.sin(u * Math.PI * 1.3);
  v += 0.048 * Math.sin(u * TAU * 13.0 + 0.7) * (0.65 + 0.35 * Math.sin(u * TAU * 2.3 + 1.9));
  v += 0.020 * Math.sin(u * TAU * 29.0 + 2.2) * (0.6 + 0.4 * Math.sin(u * TAU * 5.1));
  v += 0.020 * (vnoise(u * 150, 3.3, 11) - 0.5);
  const KB = 0.055;                       // boshi (hamon turns back through the kissaki)
  if (u < KB) v += 0.62 * Math.pow(1 - u / KB, 1.5);
  return v;
}

function drawHorimono(W, H) {
  const { c, g } = makeCanvas(W, H);
  const rnd = mulberry32(7);
  const x0 = 0.30 * W, x1 = 0.955 * W;
  // panel border lines (a long shallow recessed panel, as on the reference blade)
  softStroke(g, () => { g.moveTo(x0, 0.395 * H); g.lineTo(x1, 0.395 * H); }, 2.2, 0.9);
  softStroke(g, () => { g.moveTo(x0, 0.945 * H); g.lineTo(x1, 0.945 * H); }, 2.2, 0.9);
  softStroke(g, () => { g.moveTo(x0, 0.395 * H); g.lineTo(x0, 0.945 * H); }, 2.2, 0.9);
  // flowing waves
  for (let k = 0; k < 6; k++) {
    const yb = (0.47 + 0.085 * k) * H;
    const A1 = (0.026 + 0.02 * rnd()) * H, A2 = (0.010 + 0.010 * rnd()) * H;
    const l1 = (0.13 + 0.10 * rnd()) * W, l2 = (0.04 + 0.04 * rnd()) * W;
    const p1 = rnd() * 6.283, p2 = rnd() * 6.283;
    softStroke(g, () => {
      for (let x = x0 + 4; x <= x1; x += 5) {
        const y = yb + A1 * Math.sin(x / l1 * 6.283 + p1) + A2 * Math.sin(x / l2 * 6.283 + p2);
        if (x === x0 + 4) g.moveTo(x, y); else g.lineTo(x, y);
      }
    }, 2.6, 0.9);
  }
  // swirls
  for (let k = 0; k < 10; k++) {
    const cx = (0.335 + 0.062 * k + 0.02 * rnd()) * W, cy = (0.50 + 0.36 * rnd()) * H;
    const r0 = (0.026 + 0.022 * rnd()) * H;
    softStroke(g, () => spiralPath(g, cx, cy, r0, 2.3, rnd() > 0.5 ? 1 : -1, rnd() * 6.28), 2.4, 1.0);
  }
  return canvasToFloat(g, W, H);
}

function makeBladeMaps(THREE, aniso) {
  const W = 4096, H = 384, N = W * H;
  const eng = drawHorimono(W, H);
  const hgt = new Float32Array(N);
  const col = new Uint8ClampedArray(N * 4);
  const orm = new Uint8ClampedArray(N * 4);
  const vh = new Float32Array(W), warp = new Float32Array(W);
  for (let i = 0; i < W; i++) { const u = i / (W - 1); vh[i] = hamonLine(u); warp[i] = vnoise(u * 260, 1.7, 3) - 0.5; }
  for (let j = 0; j < H; j++) {
    const v = j / (H - 1);
    const bv = sstep(0.38, 0.42, v) * (1 - sstep(0.94, 0.955, v));
    for (let i = 0; i < W; i++) {
      const u = i / (W - 1), k = j * W + i, o = k * 4;
      // folded-steel grain: long wavy streaks
      const vv = j * 0.22 + warp[i] * 9.0, uu = i * 0.045;
      const grain = vnoise(uu, vv, 21) * 0.5 + vnoise(uu * 2.9 + 13.1, vv * 2.7, 22) * 0.3 + vnoise(uu * 0.35 + 5.0, vv * 0.45, 23) * 0.55 - 0.675;
      const dN = vh[i] - v;
      const wob = (vnoise(u * 400, v * 30, 9) - 0.5) * 0.016;
      const dW = dN + wob;                                    // > 0 inside the yakiba (hamon)
      const m = sstep(-0.011, 0.011, dW);                     // crisp core of the temper line
      const nio = sstep(-0.085, 0.012, dW) * (1 - m);         // nioi: a soft misty halo on the ji side
      const e = Math.min(eng[k], 1);
      const bm = sstep(0.28, 0.34, u) * (1 - sstep(0.94, 0.965, u)) * bv;
      hgt[k] = grain * (1 - 0.72 * m) - e * 1.5;
      // ashi: short legs of hamon reaching down into the ji; utsuri: a faint milky shadow of the temper line further up
      const ashi = sstep(0.60, 0.78, vnoise(i * 0.05, 7.7, 41)) * sstep(-0.085, -0.02, dW) * (1 - sstep(-0.02, 0.012, dW));
      const uts = sstep(-0.50, -0.30, dW) * (1 - sstep(-0.30, -0.14, dW)) * sstep(0.35, 0.70, vnoise(u * 38, v * 9, 63));
      // colour (sRGB bytes)
      const gj = 0.93 + 0.14 * grain;
      const jr = 168 * gj * (1 + 0.07 * uts), jg = 176 * gj * (1 + 0.07 * uts), jb = 190 * gj * (1 + 0.07 * uts);
      const hr = 198 * (0.95 + 0.10 * grain), hg = 201 * (0.95 + 0.10 * grain), hb = 207 * (0.95 + 0.10 * grain);
      const mist = Math.min(1, nio * (0.45 + 0.55 * vnoise(u * 900, v * 40, 17)) + ashi * 0.7);   // how much of the ha colour leaks into the ji
      let r = mixf(mixf(jr, hr, mist * 0.55), hr, m), gg = mixf(mixf(jg, hg, mist * 0.55), hg, m), b = mixf(mixf(jb, hb, mist * 0.55), hb, m);
      // polish: very fine lengthwise hazes and scratches that only show in grazing reflections
      const scr = sstep(0.74, 0.90, vnoise(i * 0.012, j * 2.6, 55)) * (0.5 + 0.5 * vnoise(i * 0.2, j * 0.3, 56));
      let rough = mixf(0.17 + 0.05 * grain + 0.07 * scr, 0.44 + 0.06 * grain, m);
      rough += 0.10 * mist;
      let metal = mixf(1.0, 0.93, m);
      // nie: tiny bright crystals along the temper line
      const hs = hash2(i, j, 77);
      if (hs > 0.9985 && Math.abs(dN) < 0.05) { r += 16; gg += 16; b += 18; rough = 0.18; }
      // horimono panel: satin silver with darker grooves
      rough += bm * 0.08;
      const dark = 1 - 0.20 * e;
      r *= dark * (1 + 0.05 * bm); gg *= dark * (1 + 0.05 * bm); b *= dark * (1 + 0.05 * bm);
      rough += e * 0.10;
      col[o] = r; col[o + 1] = gg; col[o + 2] = b; col[o + 3] = 255;
      orm[o] = 255; orm[o + 1] = clamp01(rough) * 255; orm[o + 2] = clamp01(metal) * 255; orm[o + 3] = 255;
    }
  }
  const nrm = heightToNormal(boxBlur(hgt, W, H, 1, false, false), W, H, 1.0, false, false);
  return {
    map: makeDataTexture(THREE, col, W, H, { srgb: true, aniso }),
    normalMap: makeDataTexture(THREE, nrm, W, H, { aniso }),
    ormMap: makeDataTexture(THREE, orm, W, H, { aniso }),
  };
}

// shinogi-ji / mune: mirror polish with very fine streaks (tileable)
function makePolishMaps(THREE, aniso) {
  const W = 1024, H = 64, N = W * H;
  const hgt = new Float32Array(N), col = new Uint8ClampedArray(N * 4), orm = new Uint8ClampedArray(N * 4);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i, o = k * 4;
    const n = vnoiseP(i * 0.05, j * 0.6, W * 0.05 | 0, (H * 0.6) | 0, 31) * 0.6 + vnoiseP(i * 0.17, j * 1.4, (W * 0.17) | 0, (H * 1.4) | 0, 32) * 0.4 - 0.5;
    hgt[k] = n * 0.5;
    const s = 202 * (0.97 + 0.06 * n);
    col[o] = s; col[o + 1] = s + 3; col[o + 2] = s + 9; col[o + 3] = 255;
    orm[o] = 255; orm[o + 1] = (0.085 + 0.03 * n) * 255; orm[o + 2] = 255; orm[o + 3] = 255;
  }
  const nrm = heightToNormal(hgt, W, H, 0.6, true, true);
  const rep = THREE.RepeatWrapping;
  return {
    map: makeDataTexture(THREE, col, W, H, { srgb: true, aniso, wrapS: rep, wrapT: rep }),
    normalMap: makeDataTexture(THREE, nrm, W, H, { aniso, wrapS: rep, wrapT: rep }),
    ormMap: makeDataTexture(THREE, orm, W, H, { aniso, wrapS: rep, wrapT: rep }),
  };
}

// ---------- Tsuka-ito: diamond wrap (hineri-maki) with samegawa (ray skin) in the gaps ----------
// The wrap, as it is really tied: ONE strip crossing on the two flats and lying side by side around the narrow edges.
// (u: once around the grip, t: along it, in pitches.) Everything is in millimetres; the same field shapes the mesh and paints the texture.
const ITO = { C: 96, P: 18.5, N: 2048 };
{ // the strips run almost straight across the edges and turn steeply on the flats
  const N = ITO.N, sl = new Float32Array(N + 1); let sum = 0;
  for (let i = 0; i <= N; i++) { const u = i / N, d = Math.min(Math.abs(u - 0.25), Math.abs(u - 0.75)); sl[i] = 0.42 + 2.45 * Math.exp(-Math.pow(d / 0.066, 2)); if (i < N) sum += sl[i] / N; }
  ITO.phi = new Float32Array(N + 1); ITO.len = new Float32Array(N + 1); ITO.sl = sl;
  for (let i = 0; i <= N; i++) sl[i] /= sum;
  for (let i = 1; i <= N; i++) { ITO.phi[i] = ITO.phi[i - 1] + sl[i - 1] / N; ITO.len[i] = ITO.len[i - 1] + Math.hypot(ITO.C, ITO.P * sl[i - 1]) / N; }
  const off = 0.25 - ITO.phi[N / 4]; for (let i = 0; i <= N; i++) ITO.phi[i] += off;
}
const ITO_W = 0.535;
function itoStrips(u, t, o) {                               // which strip is on top here, where in it, and how high it lies
  const k = Math.min(ITO.N, Math.max(0, Math.round(u * ITO.N))), f = ITO.phi[k], d = Math.min(Math.abs(u - 0.25), Math.abs(u - 0.75));
  const dA = f - t + ITO_W * 0.5, dB = f + t - 0.5 + ITO_W * 0.5;
  const mA = Math.floor(dA), nB = Math.floor(dB), a = (dA - mA) / ITO_W, b = (dB - nB) / ITO_W, inA = a < 1, inB = b < 1, topA = ((mA + nB) & 1) === 0;
  const face = Math.exp(-Math.pow(d / 0.075, 2));           // 1 on the flats, where the strips cross
  const prof = (x) => { const q = Math.abs(x * 2 - 1); return Math.pow(Math.max(0, 1 - Math.pow(q, 5)), 0.6); };   // a flat tape with rolled edges
  const pinch = (x) => { const q = x * 2 - 1; return Math.exp(-q * q * 2.6); };                                    // twisted at the crossing (hineri): it folds up into a ridge
  const both = inA && inB, hA = inA ? 0.95 * prof(a) + 0.30 * prof(a) * (1 - Math.pow(2 * a - 1, 2)) : 0, hB = inB ? 0.95 * prof(b) + 0.30 * prof(b) * (1 - Math.pow(2 * b - 1, 2)) : 0;
  let h, onA;
  if (both) { onA = topA; const x = onA ? a : b, y = onA ? b : a; const over = prof(y); h = Math.max((onA ? hA : hB) * (1 - 0.15 * face) + over * prof(x) * (0.35 + 0.75 * face * pinch(x)), (onA ? hB : hA) * 0.8); }
  else { onA = inA; h = Math.max(hA, hB); }
  o.h = h; o.on = inA || inB; o.A = onA; o.x = onA ? a : b; o.y = onA ? b : a; o.both = both; o.face = face; o.k = k;
  o.gap = Math.min(inA ? 0 : Math.min(a * ITO_W - ITO_W, 1 - a * ITO_W), inB ? 0 : Math.min(b * ITO_W - ITO_W, 1 - b * ITO_W));      // distance to the nearest strip (pitches)
  return o;
}
const _io = {};
function itoRelief(u, v) { return itoStrips(((u % 1) + 1) % 1, v, _io).h * 0.001; }                // metres, for the mesh
function makeItoMaps(THREE, aniso) {
  const W = 2560, H = 512, N = W * H, pm = W / ITO.C;
  const hgt = new Float32Array(N), col = new Uint8ClampedArray(N * 4), col2 = new Uint8ClampedArray(N * 4), orm = new Uint8ClampedArray(N * 4), o = {};
  const LT = ITO.len[ITO.N], NST = Math.round(LT / 1.25), NC = 12;         // stitches along one turn, plaits across the tape
  const NX = 80, NY = 15;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = i / W, t = j / H, k = j * W + i, q = k * 4; itoStrips(u, t, o);
    let h, R, G, B, R2, G2, B2, ro, ao = 1;
    if (o.on) {
      // flat silk braid: columns of slanted plaits, leaning one way then the other (a herringbone), each one a bundle of filaments
      const sl = ITO.P * ITO.sl[o.k], sn = sl / Math.hypot(ITO.C, sl), x = o.x, side = (x - 0.5) * ITO_W * ITO.P * sn * (o.A ? 1 : -1);
      const al = (ITO.len[o.k] + side) / LT * NST, cx = x * NC, c = Math.floor(cx), fx = cx - c, dir = (c & 1) ? 1 : -1;
      const ph = al + dir * (fx - 0.5) * 0.95 + (c & 1) * 0.5, st = Math.floor(ph), fy = ph - st;
      const id = hash2(c + (o.A ? 0 : 40), ((st % NST) + NST) % NST, 301);
      const across = 1 - Math.pow(Math.abs(fx * 2 - 1), 2.6), alongP = Math.pow(Math.sin(Math.PI * fy), 0.55), plait = across * alongP;
      const fil = 0.5 + 0.5 * Math.sin((fy * 5.0 + fx * dir * 0.8 + id) * Math.PI * 2);                            // the filaments of a plait
      const tone = (o.A ? 1 : 0.985), edge = Math.min(x, 1 - x), selv = Math.exp(-Math.pow((edge - 0.035) / 0.022, 2));
      // folds pulled by the tension toward the crossings
      const fold = o.face * (Math.sin((x * 3.2 + 0.35 * Math.sin(al * 0.11)) * Math.PI * 2) * 0.5) * (o.both ? 1 : 0.55);
      h = o.h * 0.30 + plait * 0.150 + fil * plait * 0.022 + selv * 0.06 + fold * 0.075;
      // shade where a strip dives under the other
      const oy = o.both ? 1 : Math.min(1, Math.max(0, Math.min(Math.abs(o.y - 1) * ITO_W, (1 / ITO_W - o.y) * ITO_W)) / 0.085);
      ao = (o.both ? 1 : 0.45 + 0.55 * oy) * (0.50 + 0.50 * Math.min(1, plait * 1.5)) * (0.65 + 0.35 * Math.min(1, edge / 0.06));
      const wear = clamp01((o.h - 1.45) * 1.1) * plait * (0.5 + 0.5 * vnoiseP(i * 0.05, j * 0.05, 128, 9999, 311));   // the hand polishes the crossings paler
      const L = (0.60 + 0.42 * plait + 0.20 * fil * plait) * (0.84 + 0.32 * id) * (0.92 + 0.16 * hash2(i, j, 6)) * (0.45 + 0.55 * ao) * tone;
      R = (21 + 34 * wear) * L; G = (27 + 36 * wear) * L; B = (52 + 42 * wear) * L;
      R2 = (62 + 40 * wear) * L; G2 = (62 + 38 * wear) * L; B2 = (72 + 34 * wear) * L;
      ro = 0.62 - 0.16 * plait + 0.10 * (1 - fil) - 0.10 * wear;
    } else {
      // same (ray skin): hard, polished beads of uneven size packed together, larger along the middle of the flats
      const gx = u * NX, gy = t * NY, bx = Math.floor(gx), by = Math.floor(gy); let nod = 0, idn = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const px = ((bx + ox) % NX + NX) % NX, py = ((by + oy) % NY + NY) % NY;
        const dx = gx - (bx + ox + 0.5 + (hash2(px, py, 91) - 0.5) * 0.5 + (py & 1) * 0.5 - 0.25), dy = gy - (by + oy + 0.5 + (hash2(px, py, 92) - 0.5) * 0.45);
        const rr = (0.40 + 0.20 * hash2(px, py, 93)) * (0.88 + 0.22 * o.face), dd = (dx * dx + dy * dy) / (rr * rr);
        if (dd < 1) { const z = Math.sqrt(1 - dd) * rr * 2; if (z > nod) { nod = z; idn = hash2(px, py, 94); } }
      }
      const top = Math.min(nod, 0.80);                       // lacquered and rubbed down: the tops are flat
      h = top * 0.42 + (vnoiseP(i * 0.4, j * 0.4, 1024, 9999, 95) - 0.5) * 0.02;
      ao = 0.22 + 0.78 * sstep(0, 0.13, o.gap);
      const L = (0.42 + 0.68 * Math.min(1, nod * 1.35)) * (0.90 + 0.18 * idn) * ao;
      R = R2 = 214 * L; G = G2 = 203 * L * (0.96 + 0.04 * nod); B = B2 = 176 * L * (0.90 + 0.10 * nod);
      ro = 0.55 - 0.30 * Math.min(1, nod * 1.2);
    }
    col[q] = R; col[q + 1] = G; col[q + 2] = B; col[q + 3] = 255; col2[q] = R2; col2[q + 1] = G2; col2[q + 2] = B2; col2[q + 3] = 255;
    hgt[k] = h; orm[q] = ao * 255; orm[q + 1] = clamp01(ro) * 255; orm[q + 2] = 0; orm[q + 3] = 255;
  }
  const rep = THREE.RepeatWrapping, w = { aniso, wrapS: rep, wrapT: rep }, c = Object.assign({ srgb: true }, w);
  return { map: makeDataTexture(THREE, col, W, H, c), map2: makeDataTexture(THREE, col2, W, H, c), normalMap: makeDataTexture(THREE, heightToNormal(hgt, W, H, pm * 0.8, true, true), W, H, w), ormMap: makeDataTexture(THREE, orm, W, H, w) };
}

// ---------- shared bronze shading from a height field (cavity darkening, polished peaks) ----------
function bronzeFromHeight(hgt, W, H, wrapX, wrapY, o) {
  o = o || {};
  const col = new Uint8ClampedArray(W * H * 4), orm = new Uint8ClampedArray(W * H * 4);
  const blur = boxBlur(boxBlur(hgt, W, H, o.peakR || 4, wrapX, wrapY), W, H, o.peakR || 4, wrapX, wrapY);
  const base = o.base || [128, 80, 40], hi = o.hi || [214, 160, 88], lo = o.lo || [38, 22, 12];
  for (let k = 0; k < W * H; k++) {
    const h = hgt[k];
    const cav = clamp01(-h * 1.6);                        // grooves
    const peak = clamp01((h - blur[k]) * (o.peakGain || 7)); // convex edges worn bright
    const n = (hash2(k % W, (k / W) | 0, 5) - 0.5) * 0.10;  // fine pitting
    let r = mixf(base[0], hi[0], peak), g = mixf(base[1], hi[1], peak), b = mixf(base[2], hi[2], peak);
    r = mixf(r, lo[0], cav); g = mixf(g, lo[1], cav); b = mixf(b, lo[2], cav);
    const f = 1 + n;
    const ob = k * 4;
    col[ob] = r * f; col[ob + 1] = g * f; col[ob + 2] = b * f; col[ob + 3] = 255;
    orm[ob] = 255;
    orm[ob + 1] = clamp01(mixf(mixf(0.34, 0.20, peak), 0.62, cav) + n * 0.8) * 255;
    orm[ob + 2] = clamp01(mixf(0.96, 0.45, cav)) * 255;
    orm[ob + 3] = 255;
  }
  return { col, orm };
}

// ---------- metal fittings ----------
// Every fitting is painted as three layers: relief (what stands out), cuts (what is chiselled in), gold (where gold is laid on the dark metal).
function fillPath(g, pathFn, v) { g.save(); g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); pathFn(); g.fill(); g.restore(); }
function layer(W, H) { return makeCanvas(W, H).g; }
function blossom(rel, cut, gold, x, y, r, ro) {             // a cherry blossom in gold relief: five domed, notched petals, veins, stamens
  for (let k = 0; k < 5; k++) {
    const a = ro + k * Math.PI * 2 / 5;
    const petal = (g) => { g.moveTo(r * 0.10, 0); g.bezierCurveTo(r * 0.30, -r * 0.52, r * 0.88, -r * 0.50, r * 1.00, -r * 0.13); g.lineTo(r * 0.86, 0); g.lineTo(r * 1.00, r * 0.13); g.bezierCurveTo(r * 0.88, r * 0.50, r * 0.30, r * 0.52, r * 0.10, 0); };
    for (const g of [rel, cut, gold]) { g.save(); g.translate(x, y); g.rotate(a); }
    const gr = rel.createRadialGradient(r * 0.62, 0, r * 0.05, r * 0.55, 0, r * 0.62);
    gr.addColorStop(0, 'rgb(150,150,150)'); gr.addColorStop(0.55, 'rgb(205,205,205)'); gr.addColorStop(1, 'rgb(120,120,120)');
    rel.fillStyle = gr; rel.beginPath(); petal(rel); rel.fill();
    gold.fillStyle = '#fff'; gold.beginPath(); petal(gold); gold.fill();
    softStroke(cut, () => petal(cut), r * 0.030, 0.8);
    for (const q of [-0.22, 0, 0.22]) softStroke(cut, () => { cut.moveTo(r * 0.26, q * r * 0.35); cut.quadraticCurveTo(r * 0.5, q * r * 0.8, r * 0.74, q * r); }, r * 0.018, 0.45);
    for (const g of [rel, cut, gold]) g.restore();
  }
  for (let k = 0; k < 10; k++) {
    const a = ro + (k + 0.5) * Math.PI * 2 / 10, l = r * (k % 2 ? 0.34 : 0.26);
    softStroke(rel, () => { rel.moveTo(x, y); rel.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); }, r * 0.025, 0.5);
    fillPath(rel, () => rel.arc(x + Math.cos(a) * l, y + Math.sin(a) * l, r * 0.045, 0, 7), 255);
  }
  fillPath(rel, () => rel.arc(x, y, r * 0.10, 0, 7), 255); fillPath(gold, () => gold.arc(x, y, r * 0.16, 0, 7), 255);
}
function leaf(rel, cut, gold, x, y, r, ro) {
  const sh = (g) => { g.moveTo(0, 0); g.quadraticCurveTo(r * 0.45, -r * 0.36, r, 0); g.quadraticCurveTo(r * 0.45, r * 0.36, 0, 0); };
  for (const g of [rel, cut, gold]) { g.save(); g.translate(x, y); g.rotate(ro); }
  rel.fillStyle = 'rgb(140,140,140)'; rel.beginPath(); sh(rel); rel.fill(); gold.fillStyle = '#fff'; gold.beginPath(); sh(gold); gold.fill();
  softStroke(cut, () => { cut.moveTo(r * 0.05, 0); cut.lineTo(r * 0.9, 0); }, r * 0.03, 0.8);
  for (const q of [0.25, 0.42, 0.6]) for (const s of [-1, 1]) softStroke(cut, () => { cut.moveTo(r * q, 0); cut.lineTo(r * (q + 0.16), s * r * 0.13); }, r * 0.02, 0.5);
  for (const g of [rel, cut, gold]) g.restore();
}
function branch(rel, cut, gold, pts, w) {                   // a tapering, knotty twig through the points
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], ww = w * (1 - 0.65 * i / (pts.length - 1));
    const mx = (x0 + x1) / 2 + (y1 - y0) * 0.12 * (i % 2 ? 1 : -1), my = (y0 + y1) / 2 - (x1 - x0) * 0.12 * (i % 2 ? 1 : -1);
    const path = (g) => () => { g.moveTo(x0, y0); g.quadraticCurveTo(mx, my, x1, y1); };
    for (const [g, v] of [[rel, 150], [gold, 255]]) { g.save(); g.lineCap = 'round'; g.lineWidth = ww; g.strokeStyle = `rgb(${v},${v},${v})`; g.beginPath(); path(g)(); g.stroke(); g.restore(); }
    softStroke(rel, path(rel), ww * 0.35, 0.25);
    if (i) fillPath(rel, () => rel.arc(x0, y0, ww * 0.72, 0, 7), 190), fillPath(gold, () => gold.arc(x0, y0, ww * 0.72, 0, 7), 255);
  }
}
// height + gold mask -> albedo / ORM. dark: the patinated metal, au: the gold. The gold is rubbed thin on the ridges, dirt sits in the hollows.
function shadeMetal(hgt, gold, W, H, o) {
  const col = new Uint8ClampedArray(W * H * 4), orm = new Uint8ClampedArray(W * H * 4);
  const b1 = boxBlur(boxBlur(hgt, W, H, o.r || 5, o.wrap, false), W, H, o.r || 5, o.wrap, false);
  const D = o.dark, D2 = o.dark2, A = o.au, WR = o.worn;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i, q = k * 4, d = hgt[k] - b1[k];
    const cav = clamp01(-d * (o.cav || 0.55)), peak = clamp01(d * (o.peak || 0.45));
    const m1 = vnoiseP(i * 0.012, j * 0.012, Math.max(1, Math.round(W * 0.012)), 9999, 71), m2 = vnoise(i * 0.06, j * 0.06, 72), n = hash2(i, j, 5) - 0.5;
    const pat = clamp01(m1 * 1.5 - 0.25), wear = clamp01(vnoise(i * 0.021, j * 0.021, 77) * 2.4 - 1.35);
    let au = gold[k]; if (!o.solid) au *= 1 - 0.75 * clamp01(vnoise(i * 0.17, j * 0.17, 78) * 3.0 - 2.05) * (0.4 + wear);      // tiny losses in the gold
    const f = o.solid ? 1 + n * 0.04 + (m1 - 0.5) * 0.10 : 1 + n * 0.10 + (m2 - 0.5) * 0.16;
    let r = mixf(D[0], D2[0], pat), g = mixf(D[1], D2[1], pat), b = mixf(D[2], D2[2], pat);
    const wp = clamp01(peak * (0.55 + 0.9 * wear)); r = mixf(r, WR[0], wp); g = mixf(g, WR[1], wp); b = mixf(b, WR[2], wp);
    const gt = 0.86 + 0.20 * peak + 0.10 * (m2 - 0.5);
    r = mixf(r, A[0] * gt, au); g = mixf(g, A[1] * gt, au); b = mixf(b, A[2] * gt, au);
    const dk = 1 - 0.80 * cav; r *= dk; g *= dk; b *= dk * 0.97;
    col[q] = r * f; col[q + 1] = g * f; col[q + 2] = b * f; col[q + 3] = 255;
    let ro = mixf(o.rough || 0.46, 0.30, wp); ro = mixf(ro, 0.27, au); ro = mixf(ro, 0.80, cav * 0.8) + (m2 - 0.5) * (o.solid ? 0.05 : 0.16) + n * (o.solid ? 0.04 : 0.10);
    orm[q] = 255; orm[q + 1] = clamp01(ro) * 255; orm[q + 2] = clamp01(0.97 - 0.5 * cav) * 255; orm[q + 3] = 255;
  }
  return { col, orm };
}
function packMetal(THREE, aniso, hgt, sh, W, H, k, wrap) {
  const w = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, o = { aniso, wrapS: w, wrapT: w };
  return { map: makeDataTexture(THREE, sh.col, W, H, Object.assign({ srgb: true }, o)), normalMap: makeDataTexture(THREE, heightToNormal(hgt, W, H, k, wrap, false), W, H, o), ormMap: makeDataTexture(THREE, sh.orm, W, H, o) };
}
const IRON = { dark: [56, 53, 53], dark2: [78, 66, 58], worn: [168, 160, 152], au: [236, 184, 98] };
const SHAKUDO = { dark: [44, 42, 56], dark2: [58, 50, 58], worn: [128, 118, 122], au: [240, 190, 104] };

// the hammered skin of the iron: overlapping facets, scale pits
function hammered(x, y, cell, seed) {
  const gx = x / cell, gy = y / cell, cx = Math.floor(gx), cy = Math.floor(gy); let m = 9;
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
    const px = cx + ox, py = cy + oy, dx = gx - px - 0.15 - 0.7 * hash2(px, py, seed), dy = gy - py - 0.15 - 0.7 * hash2(px, py, seed + 1);
    m = Math.min(m, dx * dx + dy * dy + 0.25 * hash2(px, py, seed + 2));
  }
  return m;                                                 // shallow bowls meeting in soft ridges
}
function makeTsubaMaps(THREE, aniso) {
  const S = 2048, c = S / 2, Rp = S / 2;
  const rel = layer(S, S), cut = layer(S, S), gold = layer(S, S);
  const X = (x) => c + x * Rp, Y = (y) => c + y * Rp;
  const poly = (g, f, n) => { for (let q = 0; q <= n; q++) { const [x, y] = f(q / n); if (q) g.lineTo(X(x), Y(y)); else g.moveTo(X(x), Y(y)); } g.closePath(); };
  // borders carved around the openings, with a thin gold line
  const goldLine = (f, n, lw) => { gold.save(); gold.lineWidth = lw; gold.strokeStyle = '#fff'; gold.beginPath(); poly(gold, f, n); gold.stroke(); gold.restore(); softStroke(rel, () => poly(rel, f, n), lw * 0.8, 0.55); };
  for (const [fx, fy, fr, ro] of TSUBA_FLOWERS) goldLine((u) => { const a = u * Math.PI * 2, r = fr * flowerR(a) + 0.026; return [fx + Math.cos(a + ro) * r, fy + Math.sin(a + ro) * r]; }, 120, 9);
  for (const sg of [1, -1]) goldLine((u) => { const [x, y] = hitsuPt(sg, u); const d = Math.hypot(x, y - sg * 0.52) || 1; return [x + x / d * 0.030, y + (y - sg * 0.52) / d * 0.030]; }, 90, 11);
  // the seat of the seppa, struck with the chisel around the tang
  softStroke(cut, () => { cut.ellipse(c, c, 0.545 * Rp, 0.425 * Rp, 0, 0, Math.PI * 2); }, 5, 0.9);
  // rim: a gold thread between two chiselled lines, then a band of small waves
  const ring = (g, rho, lw, a) => softStroke(g, () => { g.moveTo(c + rho * Rp, c); g.arc(c, c, rho * Rp, 0, Math.PI * 2); }, lw, a);
  ring(cut, 0.928, 4, 0.9); ring(cut, 0.902, 4, 0.9);
  gold.save(); gold.lineWidth = 0.017 * Rp; gold.strokeStyle = '#fff'; gold.beginPath(); gold.arc(c, c, 0.915 * Rp, 0, 7); gold.stroke(); gold.restore();
  ring(rel, 0.915, 8, 0.6);
  // branches of cherry winding between the openings
  const P = (l) => l.map(([x, y]) => [X(x), Y(y)]);
  const br = [
    [[0.30, 0.80], [0.12, 0.84], [-0.10, 0.80], [-0.30, 0.74], [-0.46, 0.60], [-0.52, 0.46]],
    [[-0.30, 0.74], [-0.42, 0.80], [-0.54, 0.70]],
    [[0.30, 0.80], [0.44, 0.72], [0.56, 0.64]],
    [[-0.26, -0.82], [-0.05, -0.85], [0.18, -0.80], [0.34, -0.70]],
    [[0.18, -0.80], [0.32, -0.83], [0.42, -0.78]],
    [[0.62, 0.02], [0.66, 0.12], [0.80, 0.16]], [[0.62, 0.02], [0.63, -0.14], [0.72, -0.26], [0.80, -0.32]],
    [[-0.62, 0.02], [-0.66, -0.16], [-0.64, -0.30], [-0.78, -0.38]], [[-0.62, 0.02], [-0.68, 0.08], [-0.84, 0.10]],
  ];
  br.forEach((b) => branch(rel, cut, gold, P(b), 0.026 * Rp));
  [[0.02, 0.835, 0.075, 0.4], [-0.415, 0.665, 0.070, 1.3], [0.42, 0.745, 0.066, 0.2], [0.06, -0.835, 0.076, 0.9], [0.36, -0.735, 0.060, 2.1], [-0.235, -0.805, 0.062, 0.3], [0.685, 0.115, 0.052, 1.0], [0.70, -0.245, 0.062, 0.1], [-0.655, -0.255, 0.062, 1.7], [-0.70, 0.055, 0.045, 0.5]]
    .forEach(([x, y, r, ro]) => blossom(rel, cut, gold, X(x), Y(y), r * Rp, ro));
  [[-0.17, 0.79, 0.07, -0.6], [0.20, 0.84, 0.07, 0.5], [-0.52, 0.72, 0.06, 2.4], [0.24, -0.80, 0.06, -0.9], [-0.10, -0.86, 0.07, 2.7], [0.78, 0.17, 0.05, 0.4], [0.79, -0.32, 0.05, -0.6], [-0.77, -0.38, 0.055, -2.5], [-0.83, 0.10, 0.045, 2.6]]
    .forEach(([x, y, r, ro]) => leaf(rel, cut, gold, X(x), Y(y), r * Rp, ro));
  // loose petals inlaid flat
  const rnd = mulberry32(31);
  for (let q = 0; q < 26; q++) { const a = rnd() * 6.283, rr = 0.60 + 0.27 * rnd(), x = X(Math.cos(a) * rr), y = Y(Math.sin(a) * rr), z = 5 + 5 * rnd(), ro = rnd() * 6.3; gold.save(); gold.translate(x, y); gold.rotate(ro); gold.fillStyle = 'rgba(255,255,255,0.9)'; gold.beginPath(); gold.ellipse(0, 0, z, z * 0.6, 0, 0, 7); gold.fill(); gold.restore(); }
  const fr = canvasToFloat(rel, S, S), fc = canvasToFloat(cut, S, S), fg = canvasToFloat(gold, S, S);
  const soft = boxBlur(fr, S, S, 2, false, false), hgt = new Float32Array(S * S);
  const Q = 4, LS = S / Q + 2, low = new Float32Array(LS * LS);            // the hammer marks are broad: worked out on a coarse grid
  for (let j = 0; j < LS; j++) for (let i = 0; i < LS; i++) low[j * LS + i] = hammered(i * Q, j * Q, 66, 41);
  const ham = (i, j) => { const x = i / Q, y = j / Q, a = x | 0, b = y | 0, u = x - a, v = y - b, k = b * LS + a; return (low[k] * (1 - u) + low[k + 1] * u) * (1 - v) + (low[k + LS] * (1 - u) + low[k + LS + 1] * u) * v; };
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const k = j * S + i, x = (i - c) / Rp, y = (j - c) / Rp, rho = Math.hypot(x, y);
    if (rho > 1.02) continue;
    const bare = 1 - Math.min(1, fg[k] * 1.2 + soft[k]);
    // tagane-ato: radial punch marks around the tang
    const th = Math.atan2(y / 0.425, x / 0.545), e = Math.hypot(x / 0.545, y / 0.425), tag = e < 0.97 && e > 0.80 ? 0.9 * Math.max(0, Math.sin(th * 46)) : 0;
    const pit = Math.max(0, vnoise(i * 0.19, j * 0.19, 44) - 0.70) * 7;
    hgt[k] = bare * (ham(i, j) * 11.0 + (vnoise(i * 0.42, j * 0.42, 43) - 0.5) * 0.7 - pit) + (1 - bare) * (vnoise(i * 0.5, j * 0.5, 45) - 0.5) * 0.35
      + soft[k] * 9.0 - fc[k] * 2.6 - tag + sstep(0.93, 0.975, rho) * 7.0;
  }
  return packMetal(THREE, aniso, hgt, shadeMetal(hgt, fg, S, S, Object.assign({ r: 7, cav: 0.30, peak: 0.24, rough: 0.50 }, IRON)), S, S, 0.62, false);
}
function makeHammeredIron(THREE, aniso) {                   // the rounded rim and the walls of the openings
  const W = 512, H = 512, hgt = new Float32Array(W * H), z = new Float32Array(W * H);
  const cell = 64, per = W / cell;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let m = 9; const gx = i / cell, gy = j / cell, cx = Math.floor(gx), cy = Math.floor(gy);
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const px = ((cx + ox) % per + per) % per, py = ((cy + oy) % per + per) % per, dx = gx - cx - ox - 0.15 - 0.7 * hash2(px, py, 51), dy = gy - cy - oy - 0.15 - 0.7 * hash2(px, py, 52); m = Math.min(m, dx * dx + dy * dy + 0.2 * hash2(px, py, 53)); }
    hgt[j * W + i] = m * 7 + (vnoiseP(i * 0.375, j * 0.375, 192, 192, 54) - 0.5) * 1.0 - Math.max(0, vnoiseP(i * 0.1875, j * 0.1875, 96, 96, 55) - 0.72) * 8;
  }
  return packMetal(THREE, aniso, hgt, shadeMetal(hgt, z, W, H, Object.assign({ r: 6, cav: 0.28, peak: 0.26, rough: 0.46, wrap: true }, IRON)), W, H, 0.5, true);
}
function makeWorkedGold(THREE, aniso) {                     // seppa: burnished copper-gold, fine circular scratches, a warm tarnish
  const W = 512, H = 512, hgt = new Float32Array(W * H), one = new Float32Array(W * H).fill(1);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) hgt[j * W + i] = (vnoiseP(i * 0.03125, j * 0.75, 16, 384, 81) - 0.5) * 0.9 + (vnoiseP(i * 0.25, j * 0.25, 128, 128, 82) - 0.5) * 0.5;
  return packMetal(THREE, aniso, hgt, shadeMetal(hgt, one, W, H, { solid: true, r: 4, cav: 0.3, peak: 0.3, wrap: true, dark: [70, 40, 26], dark2: [90, 50, 30], worn: [200, 150, 100], au: [214, 146, 84] }), W, H, 0.6, true);
}
// fuchi, kashira, koiguchi: shakudo with a nanako ground (rows of tiny punched beads) and gold blossoms in high relief, gold rims
function makeFittingMaps(THREE, aniso, seed) {
  const W = 1280, H = 512, rel = layer(W, H), cut = layer(W, H), gold = layer(W, H), rnd = mulberry32(seed);
  const wrap = (f) => { for (const dx of [-W, 0, W]) { for (const g of [rel, cut, gold]) { g.save(); g.translate(dx, 0); } f(); for (const g of [rel, cut, gold]) g.restore(); } };
  const y0 = H * (0.46 + 0.1 * rnd()), pts = []; for (let q = 0; q <= 7; q++) pts.push([W * (0.04 + q * 0.125), y0 + Math.sin(q * 1.7 + seed) * H * 0.17]);
  const items = []; for (let q = 0; q < 7; q++) items.push([pts[q][0] + (rnd() - 0.5) * 50, pts[q][1] + (q % 2 ? 1 : -1) * H * 0.10, H * (0.115 + 0.055 * rnd()), rnd() * 6.3]);
  wrap(() => {
    branch(rel, cut, gold, pts, 17);
    items.forEach(([x, y, r, ro], q) => { leaf(rel, cut, gold, x + r * 0.6, y + r * 0.5, r * 1.15, ro); leaf(rel, cut, gold, x - r * 0.6, y - r * 0.4, r * 1.0, ro + 2.4); if (q % 3 !== 2) blossom(rel, cut, gold, x, y, r, ro); else { fillPath(rel, () => rel.arc(x, y, r * 0.30, 0, 7), 210); fillPath(gold, () => gold.arc(x, y, r * 0.30, 0, 7), 255); } });
  });
  const fr = boxBlur(canvasToFloat(rel, W, H), W, H, 2, true, false), fc = canvasToFloat(cut, W, H), fg = canvasToFloat(gold, W, H), hgt = new Float32Array(W * H);
  const px = W / 106, py = 10.4;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i, v = j / H, rim = Math.max(sstep(0.075, 0.060, v), sstep(0.925, 0.940, v));
    const row = Math.floor(j / py), ox = (((i + (row & 1) * px * 0.5) % px) / px - 0.5) * 2, oy = ((j % py) / py - 0.5) * 2, d2 = ox * ox + oy * oy;
    const bead = d2 < 1 ? Math.sqrt(1 - d2) : 0, bare = clamp01(1 - fg[k] * 1.2 - fr[k]) * (1 - rim);
    const line = Math.exp(-Math.pow((v - 0.088) / 0.006, 2)) + Math.exp(-Math.pow((v - 0.912) / 0.006, 2));
    fg[k] = Math.max(fg[k], rim);
    hgt[k] = bare * bead * 3.0 + fr[k] * 11 - fc[k] * 2.4 + rim * 5.0 - line * 3 + (vnoiseP(i * 0.4, j * 0.4, 512, 9999, 61) - 0.5) * 0.35;
  }
  return packMetal(THREE, aniso, hgt, shadeMetal(hgt, fg, W, H, Object.assign({ r: 6, cav: 0.30, peak: 0.26, rough: 0.40, wrap: true }, SHAKUDO)), W, H, 0.60, true);
}
function makeHabakiMaps(THREE, aniso) {                     // gold-foiled collar: slanted file strokes (neko-gaki), a burnished band, a stepped lip
  const W = 1024, H = 768, hgt = new Float32Array(W * H), one = new Float32Array(W * H).fill(1), g = layer(W, H), rnd = mulberry32(17);
  for (let q = 0; q < 210; q++) { const x = (q + 0.5 + (rnd() - 0.5) * 0.7) * W / 210, l = H * (0.50 + 0.06 * rnd()), y = H * (0.36 + 0.05 * rnd()), sl = 0.42 + 0.05 * rnd(); for (const dx of [-W, 0, W]) softStroke(g, () => { g.moveTo(x + dx, y); g.lineTo(x + dx + l * sl, y + l); }, 1.5 + rnd(), 0.35 + 0.5 * rnd()); }
  const f = canvasToFloat(g, W, H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const v = j / H, k = j * W + i; hgt[k] = -f[k] * 2.2 + sstep(0.30, 0.315, v) * 3.5 - Math.exp(-Math.pow((v - 0.945) / 0.006, 2)) * 3 + (vnoiseP(i * 0.0625, j * 0.6, 64, 9999, 63) - 0.5) * 0.35 + (vnoiseP(i * 0.02, j * 0.02, 20, 9999, 64) - 0.5) * 5; }
  return packMetal(THREE, aniso, hgt, shadeMetal(hgt, one, W, H, { solid: true, r: 4, cav: 0.32, peak: 0.25, wrap: true, dark: [90, 56, 30], dark2: [100, 60, 34], worn: [220, 170, 110], au: [232, 176, 96] }), W, H, 0.5, true);
}

// ---------- Saya lacquer: fine stone-grain (ishime-ji) micro relief ----------
function makeLacquerMaps(THREE, aniso) {
  const S = 512, N = S * S;
  const hgt = new Float32Array(N), col = new Uint8ClampedArray(N * 4), orm = new Uint8ClampedArray(N * 4);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const k = j * S + i, o = k * 4;
    const f = vnoiseP(i * 0.5, j * 0.5, (S * 0.5) | 0, (S * 0.5) | 0, 71) * 0.6 + vnoiseP(i * 0.13, j * 0.13, (S * 0.13) | 0, (S * 0.13) | 0, 72) * 0.5 - 0.55;
    hgt[k] = f;
    const sp = hash2(i, j, 73) > 0.9985 ? 1 : 0;            // rare metallic flecks
    const v = 16 + f * 9 + sp * 90;
    col[o] = v * 1.15; col[o + 1] = v * 0.9; col[o + 2] = v * 0.88; col[o + 3] = 255;
    orm[o] = 255; orm[o + 1] = (0.30 + f * 0.10) * 255; orm[o + 2] = sp * 255; orm[o + 3] = 255;
  }
  const nrm = heightToNormal(hgt, S, S, 0.55, true, true);
  const rep = THREE.RepeatWrapping;
  return {
    map: makeDataTexture(THREE, col, S, S, { srgb: true, aniso, wrapS: rep, wrapT: rep }),
    normalMap: makeDataTexture(THREE, nrm, S, S, { aniso, wrapS: rep, wrapT: rep }),
    ormMap: makeDataTexture(THREE, orm, S, S, { aniso, wrapS: rep, wrapT: rep }),
  };
}
