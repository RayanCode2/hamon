// ===== small utilities: PRNG, noise, blur, normal-map baking =====
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(ix, iy, seed) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function sstep(a, b, x) { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); }
function mixf(a, b, t) { return a + (b - a) * t; }
function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
function vnoise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
// periodic value noise (period px,py in lattice cells) -> tileable textures
function vnoiseP(x, y, px, py, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const x0 = ((ix % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((iy % py) + py) % py, y1 = (y0 + 1) % py;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed), c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

// separable box blur (run twice for a near-gaussian), optional wrap
function boxBlur(src, w, h, r, wrapX, wrapY) {
  if (r < 1) return src;
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let k = -r; k <= r; k++) {
      let xx = k; xx = wrapX ? ((xx % w) + w) % w : Math.min(Math.max(xx, 0), w - 1);
      acc += src[row + xx];
    }
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc * inv;
      let xa = x + r + 1, xb = x - r;
      xa = wrapX ? xa % w : Math.min(xa, w - 1);
      xb = wrapX ? ((xb % w) + w) % w : Math.max(xb, 0);
      acc += src[row + xa] - src[row + xb];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) {
      let yy = k; yy = wrapY ? ((yy % h) + h) % h : Math.min(Math.max(yy, 0), h - 1);
      acc += tmp[yy * w + x];
    }
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc * inv;
      let ya = y + r + 1, yb = y - r;
      ya = wrapY ? ya % h : Math.min(ya, h - 1);
      yb = wrapY ? ((yb % h) + h) % h : Math.max(yb, 0);
      acc += tmp[ya * w + x] - tmp[yb * w + x];
    }
  }
  return out;
}

// height field -> tangent-space normal map (RGBA8). Row index == V (texture is uploaded with flipY=false)
function heightToNormal(H, w, h, strength, wrapX, wrapY) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const ym = wrapY ? (y - 1 + h) % h : Math.max(y - 1, 0), yp = wrapY ? (y + 1) % h : Math.min(y + 1, h - 1);
    for (let x = 0; x < w; x++) {
      const xm = wrapX ? (x - 1 + w) % w : Math.max(x - 1, 0), xp = wrapX ? (x + 1) % w : Math.min(x + 1, w - 1);
      const dx = (H[y * w + xp] - H[y * w + xm]) * 0.5 * strength;
      const dy = (H[yp * w + x] - H[ym * w + x]) * 0.5 * strength;
      let nx = -dx, ny = -dy, nz = 1;
      const il = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const o = (y * w + x) * 4;
      out[o] = (nx * il * 0.5 + 0.5) * 255;
      out[o + 1] = (ny * il * 0.5 + 0.5) * 255;
      out[o + 2] = (nz * il * 0.5 + 0.5) * 255;
      out[o + 3] = 255;
    }
  }
  return out;
}

function makeDataTexture(THREE, data, w, h, o) {
  o = o || {};
  const t = new THREE.DataTexture(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), w, h, THREE.RGBAFormat);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = o.wrapS || THREE.ClampToEdgeWrapping;
  t.wrapT = o.wrapT || THREE.ClampToEdgeWrapping;
  t.anisotropy = o.aniso || 1;
  t.colorSpace = o.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

// 2D canvas helper that returns the grayscale (red channel) as Float32 0..1
function canvasToFloat(g, w, h) {
  const d = g.getImageData(0, 0, w, h).data;
  const f = new Float32Array(w * h);
  for (let i = 0; i < f.length; i++) f[i] = Math.min(d[i * 4] / 255, 1);
  return f;
}
function makeCanvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  return { c, g };
}
// three-pass soft stroke (builds a rounded groove/ridge profile with additive blending)
function softStroke(g, pathFn, lw, alpha) {
  const passes = [[lw * 3.2, 0.10], [lw * 1.9, 0.22], [lw, 0.85]];
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const [w, a] of passes) {
    g.lineWidth = w; g.strokeStyle = `rgba(255,255,255,${(a * (alpha == null ? 1 : alpha)).toFixed(3)})`;
    g.beginPath(); pathFn(); g.stroke();
  }
  g.restore();
}
function spiralPath(g, cx, cy, r0, turns, dir, phase) {
  const steps = Math.max(24, Math.floor(turns * 40));
  for (let i = 0; i <= steps; i++) {
    const f = i / steps, a = phase + dir * f * turns * Math.PI * 2;
    const r = r0 * (1 - f * 0.92) + 0.4;
    const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
}

// ---------- 3D periodic noise volume (smoke) ----------
function vnoiseP3(x, y, z, p, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz);
  const x0 = ((ix % p) + p) % p, x1 = (x0 + 1) % p, y0 = ((iy % p) + p) % p, y1 = (y0 + 1) % p, z0 = ((iz % p) + p) % p, z1 = (z0 + 1) % p;
  const h = (a, b, c) => hash2(a + c * 131, b + c * 977, seed);
  const c000 = h(x0, y0, z0), c100 = h(x1, y0, z0), c010 = h(x0, y1, z0), c110 = h(x1, y1, z0);
  const c001 = h(x0, y0, z1), c101 = h(x1, y0, z1), c011 = h(x0, y1, z1), c111 = h(x1, y1, z1);
  const a = c000 + (c100 - c000) * sx, b = c010 + (c110 - c010) * sx, c = c001 + (c101 - c001) * sx, d = c011 + (c111 - c011) * sx;
  const e = a + (b - a) * sy, f = c + (d - c) * sy;
  return e + (f - e) * sz;
}
// tileable fbm volume, one byte per voxel
function makeSmokeVolume(THREE, S) {
  S = S || 64;
  const data = new Uint8Array(S * S * S * 2);
  const oct = [[4, 0.50, 101], [8, 0.28, 202], [16, 0.15, 303], [32, 0.07, 404]], rid = [[5, 0.50, 505], [10, 0.32, 606], [20, 0.18, 707]];
  let k = 0;
  for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0, w = 0;
    for (const [c, a, seed] of oct) v += a * vnoiseP3(x / S * c, y / S * c, z / S * c, c, seed);
    for (const [c, a, seed] of rid) { const n = 1 - Math.abs(2 * vnoiseP3(x / S * c, y / S * c, z / S * c, c, seed) - 1); w += a * n * n; }
    data[k++] = Math.max(0, Math.min(255, (v - 0.14) / 0.72 * 255)); data[k++] = Math.max(0, Math.min(255, w * 255));
  }
  const t = new THREE.Data3DTexture(data, S, S, S);
  t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

// divergence-free flow field (curl of a vector potential), tileable, RGB8 in [0,1] around 0.5
function makeFlowVolume(THREE, S) {
  S = S || 32;
  const N = S * S * S;
  const pot = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
  const seeds = [11, 23, 37];
  for (let c = 0; c < 3; c++) {
    let k = 0;
    for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      pot[c][k++] = 0.65 * vnoiseP3(x / S * 3, y / S * 3, z / S * 3, 3, seeds[c]) + 0.35 * vnoiseP3(x / S * 6, y / S * 6, z / S * 6, 6, seeds[c] + 5);
    }
  }
  const idx = (x, y, z) => ((z + S) % S) * S * S + ((y + S) % S) * S + ((x + S) % S);
  const v = new Float32Array(N * 3);
  let vmax = 1e-6;
  for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const o = idx(x, y, z) * 3;
    const dPzy = pot[2][idx(x, y + 1, z)] - pot[2][idx(x, y - 1, z)], dPyz = pot[1][idx(x, y, z + 1)] - pot[1][idx(x, y, z - 1)];
    const dPxz = pot[0][idx(x, y, z + 1)] - pot[0][idx(x, y, z - 1)], dPzx = pot[2][idx(x + 1, y, z)] - pot[2][idx(x - 1, y, z)];
    const dPyx = pot[1][idx(x + 1, y, z)] - pot[1][idx(x - 1, y, z)], dPxy = pot[0][idx(x, y + 1, z)] - pot[0][idx(x, y - 1, z)];
    v[o] = dPzy - dPyz; v[o + 1] = dPxz - dPzx; v[o + 2] = dPyx - dPxy;
    vmax = Math.max(vmax, Math.abs(v[o]), Math.abs(v[o + 1]), Math.abs(v[o + 2]));
  }
  const data = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) {
    data[i * 4] = (0.5 + 0.5 * v[i * 3] / vmax) * 255; data[i * 4 + 1] = (0.5 + 0.5 * v[i * 3 + 1] / vmax) * 255;
    data[i * 4 + 2] = (0.5 + 0.5 * v[i * 3 + 2] / vmax) * 255; data[i * 4 + 3] = 255;
  }
  const t = new THREE.Data3DTexture(data, S, S, S);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}
