// ===== HAMON katana — studio render =====
function initKatanaScene(THREE, canvas, opts) {
  opts = opts || {};
  const T = THREE, V3 = T.Vector3;
  const qs = new URLSearchParams(location.search);
  const wantFX = qs.get('fx') !== '0' && opts.fx !== false;

  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = opts.exposure || 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.VSMShadowMap;
  renderer.setClearColor(0x030304, 1);
  const aniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(30, 1, 0.05, 40);
  camera.up.set(0, 0, 1);

  // ------------------------------------------------------------------ environment (studio HDR)
  const pmrem = new T.PMREMGenerator(renderer);
  const envScene = new T.Scene();
  {
    const g = new T.SphereGeometry(30, 48, 32);
    const pos = g.attributes.position, cols = [];
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i) / 30;                       // +Z is "up" in this scene
      const k = Math.max(z, 0);
      // upper dome: dark studio with a soft rise toward the ceiling; lower half: the grey studio floor
      const c = z >= 0 ? 0.034 + 0.070 * Math.pow(k, 0.8) : 0.095 + 0.060 * z;
      cols.push(c * (z >= 0 ? 0.98 : 1.0), c, c * (z >= 0 ? 1.05 : 1.03));
    }
    g.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
    envScene.add(new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, toneMapped: false })));
  }
  function envPanel(w, h, x, y, z, color, intensity) {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(intensity), side: T.DoubleSide, toneMapped: false }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); envScene.add(m);
  }
  envPanel(2.8, 1.8, -1.4, 2.5, 2.7, 0xfff4e6, 2.5);     // key softbox (behind-left, high)
  envPanel(3.0, 2.0, 0.3, 0.3, 4.3, 0xf4f6fa, 0.6);      // overhead diffuser
  envPanel(0.55, 3.2, 3.3, 1.8, 1.6, 0xcfe0ff, 3.2);     // cool strip, right-back
  envPanel(0.38, 3.2, -3.5, -0.6, 1.4, 0xfff0e0, 3.4);   // warm strip, left
  envPanel(3.2, 1.3, 0.0, -3.7, 0.9, 0xdfe6f2, 0.55);     // low front fill card
  envPanel(3.6, 0.11, 0.0, 0.9, 3.5, 0xffffff, 6.5);    // hot thin strip -> crisp highlight line on the blade
  envPanel(0.22, 2.6, 2.1, 2.6, 2.4, 0xffffff, 5.0);     // narrow right strip -> second crisp line on the blade
  envPanel(1.6, 0.35, -2.0, 1.4, 2.2, 0xfff6ea, 4.0);    // slim front-left bar
  // tall strips on the camera side: they run down the length of an upright blade (and its edge) as crisp highlights
  envPanel(0.50, 4.4, -2.6, -3.2, 1.3, 0xfff2e2, 2.6);
  envPanel(0.34, 4.4, 2.9, -2.9, 1.1, 0xdbe8ff, 2.2);
  envPanel(0.20, 4.0, -0.5, -3.8, 1.2, 0xffffff, 2.8);
  envPanel(2.4, 1.5, 0.0, -3.3, 2.5, 0xfff6ea, 1.5);      // soft front-top box
  { // big graded wall behind the camera: a flat blade facing us mirrors a soft gradient (dark -> bright along its length), never a black void
    const gw = new T.PlaneGeometry(7.5, 4.6, 30, 8), pp = gw.attributes.position, cc = [];
    const ss = (e0, e1, x) => { const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1); return t * t * (3 - 2 * t); };
    for (let i = 0; i < pp.count; i++) {
      const x = pp.getX(i), y = pp.getY(i);
      const I = (0.05 + 0.95 * ss(-2.4, 2.8, x)) * (0.30 + 0.70 * ss(-2.3, 1.2, y)) * 0.85;
      cc.push(I * 1.0, I * 0.97, I * 0.92);
    }
    gw.setAttribute('color', new T.Float32BufferAttribute(cc, 3));
    const wm = new T.Mesh(gw, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, toneMapped: false }));
    wm.position.set(0.0, -4.2, 1.0); wm.lookAt(0, 0, 1.0); envScene.add(wm);
  }
  [45, 135, 225, 315].forEach((a, i) => { const r = 3.4, an = a * Math.PI / 180; envPanel(2.2, 2.0, Math.cos(an) * r, Math.sin(an) * r, 1.3, i % 2 ? 0xdde6f6 : 0xfff0e0, 1.7); });   // dim ring: no orientation of the blade goes black
  { // black flag: carves a hard dark band next to the key softbox so steel shows real contrast
    const f = new T.Mesh(new T.PlaneGeometry(2.6, 1.3), new T.MeshBasicMaterial({ color: 0x000000, side: T.DoubleSide, toneMapped: false }));
    f.position.set(0.9, 2.4, 2.0); f.lookAt(0, 0, 0); envScene.add(f);
  }
  { const o = pmrem._setSize.bind(pmrem); pmrem._setSize = () => o(512); }
  const envRT = pmrem.fromScene(envScene, 0.0, 0.1, 100);
  const envTex = envRT.texture;
  scene.environment = envTex;

  // ------------------------------------------------------------------ geometry: blade arc
  const L = 0.725, SORI = 0.016;
  const R = (SORI * SORI + (L / 2) * (L / 2)) / (2 * SORI);
  const PHI = Math.asin((L / 2) / R);
  const C = new V3(L / 2, R - SORI, 0);
  const UPV = new V3(0, 0, 1);
  function frameAt(a) {                               // a: metres from the tip along the blade arc (straight beyond the base)
    let p, t;
    if (a <= L) {
      const th = -PHI + a / R;
      p = new V3(C.x + R * Math.sin(th), C.y - R * Math.cos(th), 0); t = new V3(Math.cos(th), Math.sin(th), 0);
    } else {
      p = new V3(C.x + R * Math.sin(PHI), C.y - R * Math.cos(PHI), 0); t = new V3(Math.cos(PHI), Math.sin(PHI), 0);
      p.addScaledVector(t, a - L);
    }
    return { p, t, w: new V3(-t.y, t.x, 0), h: UPV };
  }
  const loft = makeLoft(T, frameAt);
  const wBase = 0.0157, wYok = 0.0117, hBase = 0.0058, KB = 0.05;
  function halfW(t) {
    if (t >= KB) return mixf(wYok, wBase, (t - KB) / (1 - KB));
    return wYok * Math.pow(Math.max(t, 0) / KB, 0.82);
  }
  function halfH(t) { const w = halfW(t) / wBase; return hBase * (0.70 + 0.30 * Math.min(t * 1.2, 1)) * Math.sqrt(Math.max(w, 0)) ; }
  function bladeShift(t) { return 0.0058 * Math.pow(Math.max(0, 1 - Math.max(t, 0) / 0.075), 1.4); }

  function sstepf(a, b, x) { return sstep(a, b, x); }
  const tList = [];
  { const N = 300; for (let i = 0; i <= N; i++) tList.push(Math.pow(i / N, 1.45)); }
  function edgePt(t, py, pz) {
    const f = frameAt(t * L), w = halfW(t), h = halfH(t), sh = bladeShift(t);
    return f.p.clone().addScaledVector(f.w, py * w + sh).addScaledVector(f.h, pz * h);
  }
  function bladeStrip(cA, cB, uScale) {
    const pos = [], uv = [], idx = [];
    for (let r = 0; r < 2; r++) {
      const c = r === 0 ? cA : cB;
      for (let i = 0; i < tList.length; i++) { const p = edgePt(tList[i], c[0], c[1]); pos.push(p.x, p.y, p.z); uv.push(tList[i] * uScale, r); }
    }
    const n = tList.length;
    for (let i = 0; i < n - 1; i++) idx.push(i, n + i, i + 1, i + 1, n + i, n + i + 1);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    // orient outward
    const im = n >> 1, ctr = frameAt(tList[im] * L).p;
    const a = new V3(pos[im * 3], pos[im * 3 + 1], pos[im * 3 + 2]);
    const b = new V3(pos[(n + im) * 3], pos[(n + im) * 3 + 1], pos[(n + im) * 3 + 2]);
    const c2 = new V3(pos[(im + 1) * 3], pos[(im + 1) * 3 + 1], pos[(im + 1) * 3 + 2]);
    const nrm = new V3().crossVectors(b.clone().sub(a), c2.clone().sub(a));
    const mid = a.clone().add(b).multiplyScalar(0.5).sub(ctr);
    if (nrm.dot(mid) < 0) { const I = g.index.array; for (let k = 0; k < I.length; k += 3) { const q = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = q; } }
    g.computeVertexNormals();
    return g;
  }

  // ------------------------------------------------------------------ materials
  const maps = {
    blade: makeBladeMaps(T, aniso),
    polish: makePolishMaps(T, aniso),
    ito: makeItoMaps(T, aniso),
    tsuba: makeTsubaMaps(T, aniso),
    fuchi: makeFittingMaps(T, aniso, 5),
    iron: makeHammeredIron(T, aniso),
    gold: makeWorkedGold(T, aniso),
    habaki: makeHabakiMaps(T, aniso),
    lacquer: makeLacquerMaps(T, aniso),
  };
  function pbr(m, extra) {
    const phys = extra && extra.sheen != null;
    return new (phys ? T.MeshPhysicalMaterial : T.MeshStandardMaterial)(Object.assign({
      map: m.map, normalMap: m.normalMap, roughnessMap: m.ormMap, metalnessMap: m.ormMap,
      roughness: 1, metalness: 1, envMap: envTex, envMapIntensity: 1.0,
    }, extra || {}));
  }
  const hiraMat = pbr(maps.blade, { side: T.DoubleSide, envMapIntensity: 1.12, normalScale: new T.Vector2(0.7, 0.7) });
  const polishMat = pbr(maps.polish, { side: T.DoubleSide, envMapIntensity: 1.15, normalScale: new T.Vector2(0.3, 0.3) });
  const itoMat = pbr(maps.ito, { aoMap: maps.ito.ormMap, envMapIntensity: 0.75, sheen: 0.16, sheenRoughness: 0.42, sheenColor: new T.Color(0x6f86c8) });
  const itoSayaMat = pbr(maps.ito, { map: maps.ito.map2, aoMap: maps.ito.ormMap, envMapIntensity: 0.75, sheen: 0.16, sheenRoughness: 0.42, sheenColor: new T.Color(0xb8b4b0) });
  const fuchiMat = pbr(maps.fuchi, { envMapIntensity: 1.25 });
  const kashiraMat = pbr(maps.fuchi, { envMapIntensity: 1.25 });
  const habakiMat = pbr(maps.habaki, { envMapIntensity: 1.1 });
  const tsubaMat = pbr(maps.tsuba, { envMapIntensity: 1.35 });
  const tsubaSideMat = pbr(maps.iron, { envMapIntensity: 1.35 });
  const copperMat = pbr(maps.gold, { envMapIntensity: 1.1 });
  const nakagoMat = new T.MeshStandardMaterial({ color: 0x2a2724, metalness: 0.9, roughness: 0.55, envMap: envTex });
  const lacquerMat = new T.MeshPhysicalMaterial({
    map: maps.lacquer.map, normalMap: maps.lacquer.normalMap, normalScale: new T.Vector2(0.8, 0.8),
    roughnessMap: maps.lacquer.ormMap, roughness: 1.0, metalness: 0.0,
    clearcoat: 1.0, clearcoatRoughness: 0.05, envMap: envTex, envMapIntensity: 0.7,
  });
  const hornMat = new T.MeshPhysicalMaterial({ color: 0x1b0f0b, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2, envMap: envTex });
  // tile repeat for the tsuba face (UV == shape XY in metres)
  const TR = 0.0425;
  [maps.tsuba.map, maps.tsuba.normalMap, maps.tsuba.ormMap].forEach((t) => { t.repeat.set(1 / (2 * TR), 1 / (2 * TR)); t.offset.set(0.5, 0.5); });
  maps.ito.map2.wrapS = maps.ito.map2.wrapT = T.RepeatWrapping;
  [maps.ito, maps.fuchi, maps.habaki, maps.iron, maps.gold, maps.lacquer, maps.polish].forEach((m) => [m.map, m.normalMap, m.ormMap].forEach((t) => { t.wrapS = t.wrapT = T.RepeatWrapping; }));

  const envMats = [hiraMat, polishMat, itoMat, itoSayaMat, fuchiMat, kashiraMat, habakiMat, tsubaMat, tsubaSideMat, copperMat, nakagoMat, lacquerMat, hornMat];
  // ------------------------------------------------------------------ blade
  const swordRoot = new T.Group();
  const bladeGroup = new T.Group();
  const CORN = { ha: [-1, 0], sR: [0.17, 0.55], mR: [0.92, 0.20], mL: [0.92, -0.20], sL: [0.17, -0.55] };
  [
    [CORN.ha, CORN.sR, 1, hiraMat], [CORN.sR, CORN.mR, 14, polishMat], [CORN.mR, CORN.mL, 14, polishMat],
    [CORN.mL, CORN.sL, 14, polishMat], [CORN.ha, CORN.sL, 1, hiraMat],
  ].forEach(([a, b, us, mat]) => {
    const m = new T.Mesh(bladeStrip(a, b, us), mat); m.castShadow = true; bladeGroup.add(m);
  });
  const body = new T.Group();            // everything that floats / rolls together
  swordRoot.add(body);
  body.add(bladeGroup);

  // ------------------------------------------------------------------ hilt
  const hiltGroup = new T.Group();
  function add(grp, geo, mat, o) {
    const m = new T.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = !(o && o.noReceive); grp.add(m); return m;
  }
  const aT = L + 0.0048, dT = 0.0070;           // tsuba plate
  // nakago (tang) fills the tsuba slot
  add(hiltGroup, loft({ a0: L - 0.012, a1: L + 0.09, nS: 6, nR: 24, section: () => ({ rw: 0.0127, rh: 0.0030, n: 6 }), capEnd: true }), nakagoMat);
  // habaki
  add(hiltGroup, loft({
    aList: denseList(L - 0.034, L + 0.0035, 26, 0, 0), nR: 192, uRep: 2, vRep: 1, arcU: true, capStart: true, capEnd: true,
    section: (a) => { const q = (a - (L - 0.034)) / 0.0375; return { rw: 0.0170 + 0.0014 * q, rh: 0.0052 + 0.0006 * q, n: 5.0 }; },
  }), habakiMat);
  // seppa (copper washers)
  // two on each side: a plain copper-gold one and, against the guard, a larger one with a filed (kizami) edge
  const seppa = (a0, a1, g, fl) => { const e = Math.min(0.00022, (a1 - a0) * 0.3), sc = (k) => ({ rw: 0.0222 + g - k * e, rh: 0.0172 + g - k * e, n: 2.5, fl: fl || 0, fn: 132 });
    return add(hiltGroup, loft({ aList: [a0, a0 + e, (a0 + a1) / 2, a1 - e, a1], nR: fl ? 1056 : 160, uRep: 5, vRep: 0.12, capStart: true, capEnd: true, section: (a) => sc(a <= a0 + 1e-7 || a >= a1 - 1e-7 ? 1 : 0) }), copperMat); };
  seppa(aT - 0.0022, aT - 0.0011, -0.0010); seppa(aT - 0.0011, aT, 0.0004, 0.011);
  seppa(aT + dT, aT + dT + 0.0011, 0.0004, 0.011); seppa(aT + dT + 0.0011, aT + dT + 0.0021, -0.0010);
  // tsuba
  {
    const g = new T.Group();
    add(g, buildTsubaGeometry(T, TR, dT), [tsubaMat, tsubaSideMat]);
    const f = frameAt(aT);
    const bas = new T.Matrix4().makeBasis(f.w, f.h, f.t); bas.setPosition(f.p);
    g.applyMatrix4(bas);
    hiltGroup.add(g);
  }
  // fuchi (collar)
  {
    const a0 = L + 0.0139, a1 = L + 0.0361;
    add(hiltGroup, loft({
      aList: denseList(a0, a1, 24, 0, 0), nR: 128, uRep: 2, vRep: 1, arcU: true, capStart: true, capEnd: true,
      section: (a) => { const q = (a - a0) / (a1 - a0); return { rw: 0.0192 - 0.0012 * q + 0.0012 * Math.exp(-q * 14), rh: 0.0156 - 0.0010 * q + 0.0010 * Math.exp(-q * 14), n: 2.35 }; },
    }), fuchiMat);
  }
  // tsuka (ito-wrapped grip)
  {
    const a0 = L + 0.0361, a1 = L + 0.2761;
    add(hiltGroup, loft({
      nS: 338, nR: 320, a0, a1, uRep: 1, vRep: 13, arcU: true, disp: itoRelief, capStart: true, capEnd: true,
      section: (a) => { const q = (a - a0) / (a1 - a0); return { rw: 0.0157 - 0.0010 * q + 0.0007 * Math.sin(Math.PI * q), rh: 0.0127 - 0.0009 * q + 0.0006 * Math.sin(Math.PI * q), n: 2.35 }; },
    }), itoMat);
  }
  // kashira (pommel cap)
  {
    const a0 = L + 0.2761, a1 = L + 0.3081, roll = 0.0125;
    add(hiltGroup, loft({
      aList: denseList(a0, a1, 18, 0, roll, 18), nR: 80, uRep: 2, vRep: 1, arcU: true, capStart: true,
      section: (a) => { const f = domeFactor(a, a0, a1, 0, roll); return { rw: 0.0166 * f, rh: 0.0136 * f, n: 2.3 }; },
    }), kashiraMat);
  }
  body.add(hiltGroup);

  // ------------------------------------------------------------------ saya (scabbard) — slides along the blade's own arc
  const sayaGroup = new T.Group();
  const aMouth = L - 0.030, aTipEnd = -0.012;
  function sayaSec(a, extra) {
    const t = Math.max(a, 0) / L;
    let rw = Math.max(halfW(t) + 0.0042, 0.0086) + (extra || 0);
    let rh = 0.0106 + 0.0028 * sstep(0, 0.7, t) + (extra || 0);
    let f = 1;
    if (a < 0) f = Math.sqrt(Math.max(0, 1 - Math.pow(a / aTipEnd, 2)));
    return { rw: rw * f, rh: rh * f, n: 2.7, ow: bladeShift(t) };
  }
  function sayaSeg(a0, a1, mat, extra, o) {
    o = o || {};
    const aList = o.dense ? denseList(a0, a1, o.nS || 120, o.roll0 || 0, 0, 20) : undefined;
    const g = loft({
      aList, a0, a1, nS: o.nS || 120, nR: o.nR || 64, arcU: o.arcU, disp: o.disp, uRep: o.uRep || 2, vRep: o.vRep || ((a1 - a0) / 0.04), capStart: !!o.capStart, capEnd: !!o.capEnd,
      section: (a) => sayaSec(a, extra),
    });
    return add(sayaGroup, g, mat);
  }
  sayaSeg(aTipEnd, 0.030, kashiraMat, 0.0004, { dense: true, roll0: 0.013, nS: 40, uRep: 2, vRep: 1, capEnd: true });            // kojiri
  sayaSeg(0.030, L - 0.145, lacquerMat, 0, { nS: 220, uRep: 2, vRep: (L - 0.175) / 0.04 });                                    // lacquer body
  sayaSeg(L - 0.145, L - 0.130, fuchiMat, 0.0006, { nS: 8, uRep: 2, vRep: 1, arcU: true, capStart: true, capEnd: true });                    // ring
  sayaSeg(L - 0.130, L - 0.056, itoSayaMat, -0.0010, { nS: 104, nR: 256, uRep: 1, vRep: 4, arcU: true, disp: itoRelief, capStart: true, capEnd: true });               // wrapped band
  sayaSeg(L - 0.056, aMouth, fuchiMat, 0.0007, { nS: 14, uRep: 2, vRep: 1, arcU: true, capStart: true, capEnd: true });                     // koiguchi
  // kurikata (cord knob) on the spine side
  {
    const aK = L - 0.205;
    const s = sayaSec(aK, 0);
    add(sayaGroup, loft({ a0: aK - 0.014, a1: aK + 0.014, nS: 8, nR: 32, capStart: true, capEnd: true, section: (a) => ({ rw: 0.0042, rh: 0.0060, n: 3.0, ow: s.ow + s.rw + 0.0012 }) }), hornMat);
  }
  const sayaPivot = new T.Group();
  sayaPivot.position.copy(C);
  sayaGroup.position.copy(C).negate();
  sayaPivot.add(sayaGroup);
  swordRoot.add(sayaPivot);

  scene.fog = new T.Fog(0x030304, 4.2, 9.5);              // the floor melts into the dark: no visible horizon line
  scene.add(swordRoot, body);            // scabbard and blade are separate bodies: the blade leaves the scabbard

  // ------------------------------------------------------------------ studio: floor, key light, rim
  const FLOOR_Z = -0.045;
  const floor = new T.Mesh(new T.PlaneGeometry(60, 60), new T.MeshStandardMaterial({ color: 0x0f1114, roughness: 0.88, metalness: 0.0, envMap: envTex, envMapIntensity: 0.06 }));
  floor.position.z = FLOOR_Z; floor.receiveShadow = true; scene.add(floor);

  { // a faint studio backdrop glow behind the sword, so the dark void has some depth
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
    const g = cv.getContext('2d'), gr = g.createRadialGradient(128, 118, 4, 128, 128, 126);
    gr.addColorStop(0, 'rgb(46,48,54)'); gr.addColorStop(0.35, 'rgb(22,23,27)'); gr.addColorStop(0.7, 'rgb(7,7,9)'); gr.addColorStop(1, 'rgb(3,3,4)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    g.globalCompositeOperation = 'multiply';                       // black where the backdrop meets the floor: no visible seam
    const vg = g.createLinearGradient(0, 180, 0, 120); vg.addColorStop(0, '#000'); vg.addColorStop(1, '#fff');
    g.fillStyle = vg; g.fillRect(0, 0, 256, 256);
    const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace;
    const bd = new T.Mesh(new T.PlaneGeometry(19, 12), new T.MeshBasicMaterial({ map: tx, depthWrite: false, fog: false }));
    bd.rotation.x = Math.PI / 2; bd.position.set(0.1, 6.0, 2.3); scene.add(bd);
    // the same colour as the rim of the glow, far larger: when the camera looks steeply up (the travelling along the blade) it must never see the edge of the backdrop
    const bd2 = new T.Mesh(new T.PlaneGeometry(160, 120), new T.MeshBasicMaterial({ color: 0x030304, depthWrite: false, fog: false }));
    bd2.rotation.x = Math.PI / 2; bd2.position.set(0.1, 6.05, 20); bd2.renderOrder = -2; scene.add(bd2);
  }
  const key = new T.SpotLight(0xfff1e0, 40, 0, 0.52, 1.0, 2.0);
  key.position.set(-1.3, -1.7, 2.3);
  key.target.position.set(0, 0, 0.95);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 1.2; key.shadow.camera.far = 6.0;
  key.shadow.radius = 5.5; key.shadow.blurSamples = 20;
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.0015;
  scene.add(key, key.target);
  // tight overhead light: gives the dark, crisp contact shadow directly under the sword
  const top = new T.SpotLight(0xf6f1ea, 6.5, 0, 0.36, 1.0, 2.0);
  top.position.set(0.1, -0.1, 2.7);
  top.target.position.set(0, 0, 1.0);
  top.castShadow = true;
  top.shadow.mapSize.set(2048, 2048);
  top.shadow.camera.near = 1.5; top.shadow.camera.far = 4.6;
  top.shadow.radius = 2.6; top.shadow.blurSamples = 16;
  top.shadow.bias = -0.0004; top.shadow.normalBias = 0.0012;
  scene.add(top, top.target);
  const rim = new T.DirectionalLight(0x9fb8ff, 0.5);
  rim.position.set(1.8, 1.4, 1.2); scene.add(rim);
  // travelling glint: a small warm light that glides along the steel
  const glint = new T.PointLight(0xfff0d8, 0, 0, 2.0);
  scene.add(glint);
  // a sparkle that catches on the edge at the key moments (the kissaki before the first cut, and where each stroke bites): a tiny hot HDR point + a faint cross.
  // It is the source of the anamorphic blue streak.
  const spark = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({
    uniforms: { I: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float I; varying vec2 vUv;
      void main(){
        vec2 q = (vUv - 0.5) * 2.0; float r2 = dot(q, q);
        float core = exp(-r2 * 260.0), halo = exp(-r2 * 30.0) * 0.22;
        float cross = (exp(-abs(q.y) * 90.0) * exp(-abs(q.x) * 5.0) + exp(-abs(q.x) * 90.0) * exp(-abs(q.y) * 5.0)) * 0.45;
        vec3 col = vec3(1.0, 0.97, 0.92) * core + vec3(0.55, 0.72, 1.0) * (halo + cross);
        gl_FragColor = vec4(col * I, 1.0);
      }`,
    blending: T.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
  }));
  spark.visible = false; spark.renderOrder = 20; spark.frustumCulled = false; scene.add(spark);
  const MOTION = (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 0.15 : 1.0;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  window.addEventListener('pointermove', (e) => { mouse.tx = (e.clientX / Math.max(innerWidth, 1) - 0.5) * 2; mouse.ty = (e.clientY / Math.max(innerHeight, 1) - 0.5) * 2; }, { passive: true });

  // ------------------------------------------------------------------ sizing + post FX
  let cssW = 2, cssH = 2, dpr = Math.min(window.devicePixelRatio || 1, opts.maxDpr || 2);
  const quality = { msaa: 4, bloom: 0.20, fogSteps: 32 };
  let fx = null;
  function buildFX() {
    if (!wantFX) return;
    try {
      fx = createFX(T, renderer, scene, camera, cssW, cssH, dpr, quality, [body, swordRoot]);
      const fu = fx.fog.material.uniforms;
      fu.keyPos.value.copy(key.position);
      fu.keyDir.value.copy(key.target.position).sub(key.position).normalize();
      fu.core.value.set(0.15, 0.05, 0);
      fu.rimDir.value.copy(rim.position).normalize();
    } catch (e) { console.warn('FX disabled:', e); fx = null; }
  }
  let sized = false;
  function resize() {
    const w = canvas.clientWidth || 2, h = canvas.clientHeight || 2;
    cssW = w; cssH = h;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(h, 1);
    if (sized) setView(); else camera.setViewOffset(w, h, 0, -Math.round(h * 0.075), w, h); sized = true;        // the picture sits a little low: it clears the header and the caption
    camera.updateProjectionMatrix();
    if (fx) fx.resize(w, h, dpr);
  }
  resize();
  buildFX();
  const ro = new ResizeObserver(() => resize()); ro.observe(canvas);

  // ------------------------------------------------------------------ scroll choreography
  // Stage axes: X = screen right, Y = away from the camera, Z = up.
  // The scabbard stands upright and hovers over the mist. Scrolling: a close-up on the guard -> the blade is drawn along its own arc
  // -> it swings up, cuts twice, flicks, spins about its own axis, then lowers to the floor while the scabbard topples beside it.
  const D2R = Math.PI / 180;
  const clampf = (x, a, b) => Math.min(Math.max(x, a), b);
  const sst = (u) => { u = clampf(u, 0, 1); return u * u * (3 - 2 * u); };
  const CAMD = new V3(0, -1, 0);
  const GL = frameAt(L + 0.15).p.clone();                  // the grip centre, in blade space
  const _bx = new V3(), _by = new V3(), _bz = new V3(), _t = new V3(), _f = new V3(), _g = new V3(), _m = new T.Matrix4();
  function basisQuat(d, f, out) {                          // blade-local x -> d, local z -> f (orthogonalised)
    _bx.copy(d).normalize();
    _bz.copy(f).addScaledVector(_bx, -f.dot(_bx)).normalize();
    _by.crossVectors(_bz, _bx);
    return out.setFromRotationMatrix(_m.makeBasis(_bx, _by, _bz));
  }
  // a pose is [hx, hy, hz, alpha, beta, rho]: the hand (grip centre), where the tip points
  // (alpha in the screen plane from +X, beta towards +Y) and the roll about the blade (0 = flat towards the camera)
  const _pd = new V3(), _pf = new V3(), _pr = new V3();
  function poseFrom(ch, outPos, outQuat) {
    const cb = Math.cos(ch[4]);
    _pd.set(-Math.cos(ch[3]) * cb, -Math.sin(ch[4]), -Math.sin(ch[3]) * cb);              // tip -> pommel
    if (ch[6]) { const w = clampf(ch[6], 0, 1), q = w * Math.PI / 2; _pr.set(0, -Math.cos(q), Math.sin(q)); } else _pr.copy(CAMD);   // ch[6]: 0 = the flat faces the viewer, 1 = the flat faces up (horizontal cut)
    _pf.copy(_pr).addScaledVector(_pd, -_pr.dot(_pd)).normalize().applyAxisAngle(_pd, ch[5]);
    basisQuat(_pd, _pf, outQuat);
    _g.copy(GL).applyQuaternion(outQuat);
    outPos.set(ch[0] - _g.x, ch[1] - _g.y, ch[2] - _g.z);
  }
  const _qd = new T.Quaternion(), _pos = new V3(), _sc = new V3();
  function chFromMatrix(M, out) {
    M.decompose(_pos, _qd, _sc);
    _bx.set(1, 0, 0).applyQuaternion(_qd);                 // d: tip -> pommel
    _bz.set(0, 0, 1).applyQuaternion(_qd);                 // flat normal
    _g.copy(GL).applyQuaternion(_qd).add(_pos);            // grip
    _t.copy(_bx).negate();                                 // tip direction
    out[0] = _g.x; out[1] = _g.y; out[2] = _g.z;
    out[3] = Math.atan2(_t.z, _t.x); out[4] = Math.asin(clampf(_t.y, -1, 1));
    _f.copy(CAMD).addScaledVector(_bx, -CAMD.dot(_bx)).normalize();
    out[5] = Math.atan2(_bx.dot(_by.crossVectors(_f, _bz)), _f.dot(_bz)); out[6] = 0;
    return out;
  }
  // sheathed: tip down, hilt up, flat towards the camera
  const REST_TIP = new V3(0, 0, 0.12);
  const R0 = new T.Quaternion(); basisQuat(new V3(0, 0, 1), new V3(0, -1, 0), R0);
  const M_REST = new T.Matrix4().compose(REST_TIP, R0, new V3(1, 1, 1));
  const PHI_MAX = 0.80 * 0.98 / R;                         // the blade swings out of the scabbard along its own arc (tip clears the mouth)
  const _mT = new T.Matrix4(), _mR = new T.Matrix4(), _mI = new T.Matrix4(), _mD = new T.Matrix4();
  function drawChannels(s, out) {
    _mT.makeTranslation(C.x, C.y, C.z); _mI.makeTranslation(-C.x, -C.y, -C.z); _mR.makeRotationZ(s * PHI_MAX);
    _mD.copy(M_REST).multiply(_mT).multiply(_mR).multiply(_mI);
    return chFromMatrix(_mD, out);
  }
  const DRAW0 = 0.09, DRAW1 = 0.30;
  const E = drawChannels(1, [0, 0, 0, 0, 0, 0, 0]);
  // From the end of the draw on, the blade follows ONE continuous curve through the key poses (cubic Hermite, velocities continuous).
  // Each key carries a "flow": 0 = the motion settles there (a held pose), 1 = it passes through at its natural speed, >1 = it is whipped through.
  // Four strokes need room: the timeline runs from 0 to PMAX. Up to 0.56 a unit of p is the same length of scroll as before; the ending is shifted by XT.
  const XT = 0.28, PMAX = 1 + XT;
  // Outside the performance the same timeline goes on: before 0 the opening view, after PMAX one pose per chapter (CHP), and at the very end the blade goes home.
  const PHERO = -0.25, PEND = 3.14, CHP = [1.58, 1.88, 2.18, 2.48, 2.78, 3.08], NOTO0 = 2.93, NOTO1 = 3.05;
  const HITS = [[0.574, 1.0], [0.660, 0.6], [0.767, 0.9], [0.902, 1.35]];     // where the strokes bite, and how hard
  const endP = (p) => p - XT * sst((p - 0.56) / 0.45);         // the clock of the ending
  // the same pose written on the sheet of angles where the performance ends (alpha - 180, -180 - beta, whole turns)
  function toSheet(c) { return [c[0], c[1], c[2], c[3] - Math.PI, -Math.PI - c[4], c[5] - 4 * Math.PI]; }
  const kd = (p, hx, hy, hz, a, b, r, flow, w) => [p, hx, hy, hz, a * D2R, b * D2R, r * D2R, w || 0, flow === undefined ? 1 : flow];
  const KEYS = [
    [DRAW1, E[0], E[1], E[2], E[3], E[4], E[5], 0, 0],
    [0.330, E[0], E[1], E[2], E[3], E[4], E[5], 0, 0],           // a breath after the draw
    kd(0.380, 0.05, 0.00, 1.52, -6, 12, 0, 1.5),              // the tip is thrown out to the right and carried on up, without stopping
    kd(0.430, 0.00, 0.00, 1.22, 84, 0, 25, 0),                // jodan: the blade held high
    kd(0.505, 0.01, 0.02, 1.24, 86, 2, 22, 0),                // ...and the held breath
    // The edge always LEADS the stroke: with the roll at 0 it faces the counter-clockwise side, at -180 the clockwise side.
    // 1. KESA: the diagonal, from the right shoulder down to the left
    kd(0.531, 0.08, 0.05, 1.36, 46, 16, 12, 0),
    kd(0.553, 0.00, -0.08, 1.20, 142, -34, 4, 1.35),
    kd(0.574, -0.10, -0.10, 0.91, 236, -16, 0, 0.22),
    kd(0.594, -0.09, -0.08, 0.90, 243, -8, -50, 0),           // it bites; the wrists turn the edge over
    kd(0.616, -0.09, -0.06, 0.93, 238, -6, -180, 0),
    // 2. KIRIAGE: the same line cut again, upwards
    kd(0.638, 0.00, -0.08, 1.18, 146, -22, -180, 1.30),
    kd(0.660, 0.10, 0.00, 1.38, 46, 8, -180, 0.35),
    // 3. YOKO: the horizontal cut, a flat arc that passes in front of the viewer from right to left
    kd(0.696, 0.14, 0.08, 1.20, 2, 40, -180, 0, 1),
    kd(0.716, 0.15, 0.09, 1.19, 0, 46, -180, 0, 1),
    kd(0.742, 0.02, -0.12, 1.15, 0, -72, -180, 1.35, 1),
    kd(0.767, -0.12, 0.00, 1.14, 0, -188, -180, 0.25, 1),
    kd(0.788, -0.13, 0.02, 1.14, 0, -197, -180, 0, 1),
    // 4. SHOMEN: overhead, then the vertical cut, straight down
    kd(0.834, -0.03, 0.03, 1.50, -58, -186, -180, 0.15),
    kd(0.858, -0.05, 0.04, 1.54, -46, -188, -180, 0),
    kd(0.881, 0.03, -0.02, 1.16, -122, -180, -180, 1.40),
    kd(0.902, 0.08, -0.03, 0.44, -192, -178, -180, 0.15),
    kd(0.930, 0.08, -0.02, 0.47, -187, -180, -180, 0),        // zanshin: nothing moves
    // the blade falls through a half circle, brushing the mist, and that swing becomes the spin
    kd(0.972, 0.05, 0.00, 1.10, -268, -180, -190, 1.0),
    kd(1.015, 0.00, 0.00, 1.12, -346, -178, -260, 0.9),
    kd(1.071, 0.09, 0.00, 0.84, -355, -182, -480, 1.0),       // turns about its own axis while it sinks
    kd(1.134, 0.18, 0.00, 0.55, -357, -185, -810, 0.6),
    kd(0.932 + XT, 0.50, -0.02, 0.00, -358, -187, -810, 0),   // lands flat on the floor
    kd(PMAX, 0.50, -0.02, 0.00, -358, -187, -810, 0),
    kd(CHP[0] + 0.06, 0.50, -0.02, 0.00, -358, -187, -810, 0),      // 1. steel: it lies still, the camera travels over it
    kd(CHP[1] - 0.05, 0.25, 0.00, 0.80, -420, -180, -722, 0.25),    // 2. hamon: raised, its flat to the light
    kd(CHP[1] + 0.06, 0.24, 0.00, 0.81, -418, -180, -716, 0.25),
    kd(CHP[2] - 0.06, 0.355, 0.00, 1.02, -361, -180, -900, 0.1),    // 3. balance: level, edge up
    kd(CHP[2] + 0.06, 0.355, 0.00, 1.02, -359.5, -180, -900, 0.1),
    kd(CHP[3] - 0.05, 0.00, 0.00, 0.78, -449, -180, -990, 0.2),     // 4. edge: upright, the edge turned to the viewer
    kd(CHP[3] + 0.06, 0.00, 0.00, 0.78, -451, -180, -976, 0.2),
    kd(CHP[4] - 0.07, 0.50, -0.02, 0.00, -358, -187, -810, 0),      // 5. ritual: at rest again
    kd(CHP[4] + 0.05, 0.50, -0.02, 0.00, -358, -187, -810, 0),
    [NOTO0, ...toSheet(E), 0, 0],                                    // 6. above the mouth of the scabbard, then drawChannels takes it back in
    [PEND, ...toSheet(E), 0, 0],
  ];
  const KTAN = KEYS.map((k, i) => {                          // per-key tangents (Catmull-Rom on the key times, scaled by flow)
    const a = KEYS[Math.max(i - 1, 0)], c = KEYS[Math.min(i + 1, KEYS.length - 1)], dtk = Math.max(c[0] - a[0], 1e-6);
    const m = []; for (let q = 1; q <= 7; q++) m.push(k[8] * (c[q] - a[q]) / dtk); return m;
  });
  function targetCh(p, out) {
    if (p <= KEYS[0][0]) { return drawChannels(sst((p - DRAW0) / (DRAW1 - DRAW0)), out); }
    if (p >= NOTO0) { const c = drawChannels(1 - sst((p - NOTO0) / (NOTO1 - NOTO0)), out), q = toSheet(c); for (let k = 0; k < 6; k++) out[k] = q[k]; out[6] = 0; return out; }
    let i = 0; while (i < KEYS.length - 2 && p > KEYS[i + 1][0]) i++;
    const a = KEYS[i], b = KEYS[i + 1], hh = b[0] - a[0], u = clampf((p - a[0]) / hh, 0, 1), u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    for (let k = 0; k < 7; k++) out[k] = h00 * a[k + 1] + h10 * hh * KTAN[i][k] + h01 * b[k + 1] + h11 * hh * KTAN[i + 1][k];
    return out;
  }
  // the scabbard, once empty, topples over and comes to rest on the floor behind the blade
  const LIE_TIP = new V3(-0.34, 0.15, 0.0), LIE_YAW = 0.07;
  const Q_LIE = new T.Quaternion(); basisQuat(new V3(Math.cos(LIE_YAW), Math.sin(LIE_YAW), 0), new V3(0, 0, 1), Q_LIE);
  const FALL0 = 0.405, FALL1 = 0.495;
  function sayaPose(p) {
    const u = clampf((p - FALL0) / (FALL1 - FALL0), 0, 1) * (1 - sst((p - 2.80) / 0.10)), w = u * u;   // it stands again for the last chapter
    swordRoot.quaternion.slerpQuaternions(R0, Q_LIE, w);
    swordRoot.position.lerpVectors(REST_TIP, LIE_TIP, sst(u));
    swordRoot.position.z = REST_TIP.z + (LIE_TIP.z - REST_TIP.z) * w;
  }

  // camera: [p, look x,y,z, follow-the-hand weight, distance, azimuth(deg), elevation(deg)]
  const CAMK = [
    [0.00, 0.00, 0.00, 0.86, 0.0, 0.46, 22, 36],
    [0.07, 0.00, 0.00, 0.86, 0.0, 0.36, 30, 38],
    [0.13, 0.00, 0.00, 0.92, 0.0, 0.58, 24, 24],
    [0.21, 0.00, 0.00, 1.00, 0.0, 1.05, 16, 12],
    [0.30, 0.00, 0.00, 1.34, 0.3, 1.80, 8, 8],
    [0.38, 0.00, 0.00, 1.40, 0.9, 2.05, -3, 4],            // from here on the camera is "directed": low, circling, leaning in on the held breath
    [0.43, 0.00, 0.00, 1.28, 0.9, 2.15, -13, 3],
    [0.505, 0.00, 0.00, 1.30, 0.9, 1.80, -17, 5],
    [0.531, 0.02, 0.00, 1.25, 0.9, 1.85, -32, -5],            // KESA. From the side of the raised sword, low...
    [0.556, 0.00, 0.00, 1.10, 0.9, 1.90, 0, 3],               // ...swinging round with the stroke...
    [0.580, -0.04, 0.00, 1.00, 0.9, 1.85, 34, 11],            // ...to end over it
    [0.613, -0.04, 0.00, 0.98, 0.9, 1.80, 42, -4],            // KIRIAGE. Sinks to the mist,
    [0.640, 0.02, 0.00, 1.15, 0.9, 1.90, 14, -9],             // is carried up by the blade
    [0.664, 0.05, 0.00, 1.28, 0.9, 1.90, -20, -10],
    [0.708, 0.05, 0.00, 1.15, 0.9, 2.00, -30, 13],            // YOKO. Climbs on the side the blade starts from,
    [0.742, 0.00, 0.00, 1.10, 0.9, 2.10, -8, 33],             // crosses over the flat arc against the blade
    [0.770, -0.05, 0.00, 1.12, 0.9, 2.05, 30, 24],
    [0.806, -0.05, 0.00, 1.20, 0.9, 1.95, 34, 6],
    [0.858, 0.00, 0.00, 1.42, 0.9, 1.90, 38, -15],            // SHOMEN. Crouched under the raised blade,
    [0.884, 0.03, 0.00, 1.20, 0.9, 1.85, 36, -6],             // falls with it
    [0.904, 0.05, 0.00, 0.60, 0.8, 1.80, 25, 9],
    [0.935, 0.05, 0.00, 0.50, 0.8, 1.65, 12, 14],
    [1.005, 0.00, 0.00, 1.00, 0.9, 1.60, -14, 6],
    [0.84 + XT, -0.10, 0.00, 0.55, 0.3, 1.60, -6, 22],
    [0.93 + XT, 0.12, 0.00, 0.00, 0.0, 1.80, 0, 44],
    [0.965 + XT, 0.30, 0.00, 0.00, 0.0, 1.20, -4, 42],
    [PMAX, 0.42, 0.00, 0.00, 0.0, 0.46, -8, 38],
    [CHP[0] - 0.05, 0.10, 0.00, 0.00, 0.0, 0.36, -20, 52],
    [CHP[0] + 0.05, -0.10, 0.00, 0.00, 0.0, 0.34, -26, 48],
    [CHP[1] - 0.05, 0.02, 0.00, 1.10, 0.0, 0.40, 14, -4],
    [CHP[1] + 0.05, -0.09, 0.00, 1.26, 0.0, 0.38, 6, 4],
    [CHP[2] - 0.05, 0.00, 0.00, 1.02, 0.0, 2.20, -10, 5],
    [CHP[2] + 0.05, 0.00, 0.00, 1.02, 0.0, 2.10, -4, 4],
    [CHP[3] - 0.05, 0.00, 0.00, 1.20, 0.0, 0.80, 5, -6],
    [CHP[3] + 0.05, 0.00, 0.00, 1.32, 0.0, 0.70, -4, 2],
    [CHP[4] - 0.05, 0.28, 0.00, 0.02, 0.0, 0.80, 34, 17],
    [CHP[4] + 0.05, 0.24, 0.00, 0.03, 0.0, 0.88, 42, 20],
    [NOTO0, 0.00, 0.00, 0.95, 0.0, 2.30, 14, 6],
    [NOTO1, 0.00, 0.00, 0.72, 0.0, 1.95, 10, 9],
    [PEND, 0.00, 0.00, 0.72, 0.0, 1.88, 6, 10],
  ];
  const CAMF = new V3(0, 0, -0.12);                        // when following, look a little below the hand
  function hermite(t0, t1, v0, v1, m0, m1, p) {
    const h = t1 - t0, u = (p - t0) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * h * m0 + (-2 * u3 + 3 * u2) * v1 + (u3 - u2) * h * m1;
  }
  // where the picture sits in the window: [p, share of the width to the right, (portrait) share of the height upwards]
  const SHIFT = [[PHERO, 0.22, 0.10], [0, 0, 0], [PMAX, 0, 0], [CHP[0] - 0.06, 0.21, 0.20], [CHP[0] + 0.10, 0.21, 0.20], [CHP[1] - 0.06, -0.17, 0.20], [CHP[1] + 0.10, -0.17, 0.20], [CHP[2] - 0.06, 0, -0.07], [CHP[2] + 0.08, 0, -0.07], [CHP[3] - 0.06, 0.20, 0.20], [CHP[3] + 0.10, 0.20, 0.20], [CHP[4] - 0.06, -0.25, 0.20], [CHP[4] + 0.06, -0.25, 0.20], [NOTO0, 0.24, 0.24], [PEND, 0.24, 0.24]];
  let vX = 0, vY = 0;
  function frameShift(p) {
    let i = 0; while (i < SHIFT.length - 2 && p > SHIFT[i + 1][0]) i++;
    const a = SHIFT[i], b = SHIFT[i + 1], u = sst((p - a[0]) / (b[0] - a[0])), por = sst((1.15 - camera.aspect) / 0.3);
    const x = mixf(a[1], b[1], u) * (1 - por), y = mixf(a[2], b[2], u) * por;
    if (Math.abs(x - vX) + Math.abs(y - vY) > 1e-5) { vX = x; vY = y; setView(); }
  }
  function setView() { camera.setViewOffset(cssW, cssH, -vX * cssW, vX || vY ? (vY - 0.075) * cssH : -Math.round(cssH * 0.075), cssW, cssH); }
  const HEROC = [0, 0, 0.66, 0, 2.05, -16, 7];
  function camAt(p, out) {
    if (p < 0) { camAt(0, out); const w = sst(p / PHERO); for (let k = 0; k < 7; k++) out[k] = k === 4 ? Math.exp(mixf(Math.log(out[4]), Math.log(HEROC[4]), w)) : mixf(out[k], HEROC[k], w); return out; }
    let i = 0; while (i < CAMK.length - 2 && p > CAMK[i + 1][0]) i++;
    const a = CAMK[i], b = CAMK[i + 1], pa = CAMK[Math.max(i - 1, 0)], nb = CAMK[Math.min(i + 2, CAMK.length - 1)];
    for (let k = 1; k < 8; k++) {
      const m0 = 0.85 * (b[k] - pa[k]) / Math.max(b[0] - pa[0], 1e-6), m1 = 0.85 * (nb[k] - a[k]) / Math.max(nb[0] - a[0], 1e-6);
      out[k - 1] = hermite(a[0], b[0], a[k], b[k], i === 0 ? (b[k] - a[k]) / (b[0] - a[0]) * 0.85 : m0, i === CAMK.length - 2 ? (b[k] - a[k]) / (b[0] - a[0]) * 0.85 : m1, p);
    }
    return out;                                            // lx, ly, lz, follow, dist, az, el
  }

  const P_TIP = frameAt(0).p.clone(), P_POM = frameAt(L + 0.31).p.clone();
  const _cm = new V3(), _lp = new V3(), _lq = new T.Quaternion(), _la = new V3(), TGLA = [0, 0, 0, 0, 0, 0, 0];
  function swordMidAt(ch, out) {                          // where the middle of the sword will be for a given set of channels
    poseFrom(ch, _lp, _lq);
    return out.copy(P_TIP).add(P_POM).multiplyScalar(0.5).applyQuaternion(_lq).add(_lp);
  }
  const GLIDE_IN0 = 0.382, GLIDE_IN1 = 0.436, GLIDE_S0 = 0.440, GLIDE_S1 = 0.502, GLIDE_OUT0 = 0.502, GLIDE_OUT1 = 0.558;
  const GLIDE_AZ = 35, GLIDE_R0 = 0.12, GLIDE_R1 = 0.19;
  const _gp = new V3(), _gn = new V3(), _gc = new V3(), _gq = new V3();
  const SHOTS = [[0.531, 0.553, 0.574, 0.9], [0.616, 0.638, 0.660, 0.7], [0.716, 0.742, 0.767, 0.8], [0.858, 0.881, 0.904, 0.55]];   // [wind-up, mid-stroke, impact, force]
  const _sp = new V3(), _hp = new V3(), _hq = new T.Quaternion();
  const PINGS = [[0.5035, 15, 0.0055], [0.577, 8, 0.0045], [0.770, 8, 0.0045], [0.905, 11, 0.0050], [0.906 + XT, 6, 0.007]];   // [p, peak (HDR), width]
  // the wake of the blade: the surface actually swept by the last third of the edge during the past ~0.15 s, a cold light that fades behind the stroke
  const RN = 160, RC = 5, RLIFE = 0.17, RSUB = 5;
  const rPos = new Float32Array(RN * RC * 3), rA = new Float32Array(RN * RC * 2);
  const rGeo = new T.BufferGeometry();
  rGeo.setAttribute('position', new T.BufferAttribute(rPos, 3)); rGeo.setAttribute('aw', new T.BufferAttribute(rA, 2));
  { const ix = []; for (let i = 0; i < RN - 1; i++) for (let j = 0; j < RC - 1; j++) { const a = i * RC + j; ix.push(a, a + 1, a + RC, a + 1, a + RC + 1, a + RC); } rGeo.setIndex(ix); }
  const wake = new T.Mesh(rGeo, new T.ShaderMaterial({
    uniforms: { gain: { value: 1 } },
    vertexShader: 'attribute vec2 aw; varying vec2 vA; void main(){ vA = aw; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float gain; varying vec2 vA;
      void main(){                                       // vA.x: 0 at the inner border, 1 at the tip; vA.y: strength (already faded with age)
        float u = clamp(vA.x, 0.0, 1.0), a = vA.y * vA.y;
        float sheet = pow(u, 2.2) * 0.16, rim = pow(u, 26.0) * 1.5;
        vec3 c = mix(vec3(0.10, 0.30, 1.0), vec3(0.62, 0.80, 1.0), a);
        gl_FragColor = vec4(c * (sheet + rim) * a * gain, 1.0);
      }`,
    blending: T.AdditiveBlending, transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false,
  }));
  wake.frustumCulled = false; wake.visible = false; scene.add(wake);
  const RH = [], CHQ = [0, 0, 0, 0, 0, 0, 0], _rc = [0, 0, 0, 0, 0, 0, 0], _rp = new V3(), _rq = new T.Quaternion(), RL = [];
  for (let j = 0; j < RC; j++) RL.push(edgePt(mixf(0.42, 0.004, Math.pow(j / (RC - 1), 0.7)), -1, 0));
  let rInit = false;
  function wakeStep(dt, on) {
    if (!rInit || !on) { RH.length = 0; for (let i = 0; i < 7; i++) CHQ[i] = CHF[i]; rInit = true; wake.visible = false; return; }
    for (let q = 1; q <= RSUB; q++) {
      for (let i = 0; i < 7; i++) _rc[i] = CHQ[i] + (CHF[i] - CHQ[i]) * q / RSUB;
      poseFrom(_rc, _rp, _rq);
      const h = { t: clock - dt * (1 - q / RSUB), v: 0, P: RL.map((r) => r.clone().applyQuaternion(_rq).add(_rp)) };
      if (RH.length) { const o = RH[0]; h.v = o.P[RC - 1].distanceTo(h.P[RC - 1]) / Math.max(h.t - o.t, 1e-4); }
      RH.unshift(h);
    }
    for (let i = 0; i < 7; i++) CHQ[i] = CHF[i];
    while (RH.length > RN || (RH.length && clock - RH[RH.length - 1].t > RLIFE)) RH.pop();
    let mx = 0;
    for (let i = 0; i < RN; i++) {
      const h = RH[Math.min(i, RH.length - 1)], age = (clock - h.t) / RLIFE, st = i < RH.length ? sst((h.v - 2.2) / 6.5) * Math.max(0, 1 - age) : 0;
      mx = Math.max(mx, st);
      for (let j = 0; j < RC; j++) { const k = i * RC + j, P = h.P[j]; rPos[k * 3] = P.x; rPos[k * 3 + 1] = P.y; rPos[k * 3 + 2] = P.z; rA[k * 2] = j / (RC - 1); rA[k * 2 + 1] = st; }
    }
    wake.visible = mx > 0.01;
    if (wake.visible) { rGeo.attributes.position.needsUpdate = true; rGeo.attributes.aw.needsUpdate = true; }
  }
  const FLP = [0, 0.10, 0.20, 0.31, 0.43, 0.56, 0.70, 0.86, 1.0].map((a) => ({ r: frameAt(a).p.clone(), w: new V3() })), _fl = new V3(); let flInit = false;
  const bump = (p, c, w) => { const x = (p - c) / w; return Math.exp(-x * x); };
  const _gl = new V3(), _pj = new V3();
  // window position (px) of a point of the sword, for the drawn dimensions
  function screenOf(a, side) { const f = frameAt(a); _pj.copy(f.p).addScaledVector(f.w, side || 0); body.localToWorld(_pj); _pj.project(camera); return [(_pj.x * 0.5 + 0.5) * cssW, (0.5 - _pj.y * 0.5) * cssH]; }
  let progress = 0, clock = 0, pS = 0, pV = 0, pInit = false;
  function setProgress(p) { progress = Math.min(Math.max(p, PHERO), PEND); }

  const _look = new V3(), _A = new V3(), _B = new V3(), LS = new V3(), LV = new V3();
  let camInit = false, camInit2 = false, prevPc = 0, fitS = 2, distS = 1, distV = 0, distInit = false, prevPd = 0;
  const CH = [0, 0, 0, 0, 0, 0, 0], CHV = [0, 0, 0, 0, 0, 0, 0], TG = [0, 0, 0, 0, 0, 0, 0], CHF = [0, 0, 0, 0, 0, 0, 0], CC = [0, 0, 0, 0, 0, 0, 0];
  let chInit = false, prevP = 0, agit = 0, fogT = 0, stirX = 0, stirY = 0, prevAx = 0, prevAy = 0;
  const KEY_A = new V3(-1.3, -1.7, 2.3), KEY_B = new V3(-1.0, -1.35, 1.95), TGT_A = new V3(0, 0, 0.95), TGT_B = new V3(0.15, 0.05, 0.0);
  const mixf3 = (a, b, w, o) => o.set(a.x + (b.x - a.x) * w, a.y + (b.y - a.y) * w, a.z + (b.z - a.z) * w);

  function update(dt) {
    dt = Math.min(Math.max(dt, 0.001), 0.05);
    clock += dt;
    // the wheel arrives in notches: a critically damped spring turns them into one continuous glide (no overshoot, no steps)
    if (!pInit) { pS = progress; pV = 0; pInit = true; }
    {
      const wp = 9.0 - 1.5 * sst((pS - 0.30) / 0.03), nn = Math.max(1, Math.ceil(dt / 0.004)), hh = dt / nn;
      for (let q = 0; q < nn; q++) { pV += (wp * wp * (progress - pS) - 2 * wp * pV) * hh; pS += pV * hh; }
      pS = clampf(pS, PHERO, PEND);
      if (Math.abs(progress - pS) < 1e-5 && Math.abs(pV) < 1e-4) { pS = progress; pV = 0; }
    }
    const p = pS, op = endP(p), t = clock * MOTION, MO = MOTION;
    mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 2.5); mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 2.5);

    // --- the blade follows the scroll through a stiff spring: crisp, but with a little weight in the swings
    targetCh(p, TG);
    // each stroke stops dead: the steel rings for an instant
    for (let i = 0; i < HITS.length; i++) {
      const u = (p - HITS[i][0]) / 0.030;
      if (u > 0 && u < 1) { const a = HITS[i][1] * Math.exp(-4.2 * u) * Math.sin(u * 30) * (1 - u); TG[i === 2 ? 4 : 3] += 0.055 * a; TG[2] += 0.012 * a; }
    }
    if (!chInit || Math.abs(p - prevP) > 0.2) { for (let i = 0; i < 7; i++) { CH[i] = TG[i]; CHV[i] = 0; } chInit = true; }
    prevP = p;
    const wn = 52 + (19 - 52) * sst((p - DRAW1) / 0.05), zt = 0.82 + 0.04 * sst((p - DRAW1) / 0.05);
    const n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n;
    for (let s = 0; s < n; s++) for (let i = 0; i < 7; i++) { CHV[i] += (wn * wn * (TG[i] - CH[i]) - 2 * zt * wn * CHV[i]) * h; CH[i] += CHV[i] * h; }
    // a slow float once the blade is free
    const fl = sst((p - DRAW1) / 0.04) * (1 - sst((op - 0.90) / 0.03) + sst((p - 1.74) / 0.08) * (1 - sst((p - 2.60) / 0.06))) * MO;
    for (let i = 0; i < 7; i++) CHF[i] = CH[i];
    CHF[0] += fl * 0.006 * Math.sin(t * 0.83); CHF[1] += fl * 0.004 * Math.sin(t * 0.61 + 1.0); CHF[2] += fl * 0.007 * Math.sin(t * 0.97 + 0.4);
    CHF[5] += fl * 0.03 * Math.sin(t * 0.77 + 2.0);
    poseFrom(CHF, body.position, body.quaternion);
    wakeStep(dt, p > 0.52 && op < 0.80);
    sayaPose(p);
    body.updateMatrixWorld(true); swordRoot.updateMatrixWorld(true);

    // reflections glide over the steel as the studio "turns"
    const lightW = sst((p - 1.74) / 0.08) * (1 - sst((p - 1.98) / 0.07));
    const er = 0.18 * Math.sin(t * 0.31) + 0.5 * (Math.min(op, 1) - 0.5) + lightW * 1.1 * mouse.x;   // chapter 2: the visitor moves the lamp
    for (let i = 0; i < envMats.length; i++) envMats[i].envMapRotation.z = er;

    // lights: the key moves from the presentation rig to the one that suits the sword lying on the floor
    const kw = sst((op - 0.70) / 0.22) * (1 - sst((p - 1.66) / 0.12) * (1 - sst((p - 2.58) / 0.12)) - sst((p - 2.85) / 0.08));
    mixf3(KEY_A, KEY_B, kw, key.position); mixf3(TGT_A, TGT_B, kw, key.target.position);
    mixf3(new V3(0.1, -0.1, 2.7), new V3(0.15, -0.05, 2.3), kw, top.position); mixf3(new V3(0, 0, 1.0), new V3(0.15, 0.05, 0), kw, top.target.position);

    // glint sweep along the blade, base -> tip, every ~7 s
    {
      const cyc = (clock % 7.0) / 7.0, g = cyc / 0.34;
      if (g < 1) {
        const a = mixf(L + 0.02, 0.03, sst(g)), f = frameAt(a);
        glint.position.copy(f.p).addScaledVector(f.h, 0.075).addScaledVector(f.w, 0.004);
        body.localToWorld(glint.position);
        glint.intensity = Math.pow(Math.sin(Math.PI * g), 1.6) * 0.10;
      } else glint.intensity = 0;
      glint.intensity *= 1 - 0.6 * sst((p - 1.36) / 0.1) * (1 - sst((p - 1.68) / 0.06));
      if (lightW > 0.01) { const f = frameAt(mixf(0.62, 0.06, clampf(0.5 - mouse.y * 0.5, 0, 1))); _gl.copy(f.p).addScaledVector(f.h, 0.10); body.localToWorld(_gl); glint.position.lerp(_gl, lightW); glint.intensity = mixf(glint.intensity, 0.05, lightW); }
    }

    if (fx) {                                    // feed the mist the sword (for its volumetric shadow), the lights and the glint
      const fu = fx.fog.material.uniforms;
      _A.copy(frameAt(0).p); body.localToWorld(_A); _B.copy(frameAt(L + 0.31).p); body.localToWorld(_B);
      fu.swA.value.copy(_A); fu.swB.value.copy(_B);
      fu.keyPos.value.copy(key.position); fu.keyDir.value.copy(key.target.position).sub(key.position).normalize();
      fu.glintPos.value.copy(glint.position); fu.glintI.value = glint.intensity;
      fu.strength.value = 1 - 0.62 * sst((p - 2.62) / 0.08) * (1 - sst((p - 2.84) / 0.06));   // chapter 5 looks through the mist from inside
      fu.wind.value.set(0.20 * Math.sin(t * 0.07 + 0.5), 0.10 * Math.cos(t * 0.05));
      // the mist is dragged and stirred by the moving blade
      const hv = Math.hypot(CHV[0], CHV[1], CHV[2]), av = Math.abs(CHV[3]) + Math.abs(CHV[4]) + 0.4 * Math.abs(CHV[5]);
      const act = Math.min(1.6, 0.30 * hv + 0.09 * av);
      agit += (act * MO - agit) * (1 - Math.exp(-dt / (act * MO > agit ? 0.14 : 1.8)));
      const vx = clampf((_A.x - prevAx) / Math.max(dt, 1e-3), -4, 4), vy = clampf((_A.y - prevAy) / Math.max(dt, 1e-3), -4, 4);
      prevAx = _A.x; prevAy = _A.y;
      stirX += vx * 0.10 * dt * MO; stirY += vy * 0.10 * dt * MO;
      if (fx.fog.enabled) {                                // the blade pushes the air it moves through, all along its length
        const jump = !flInit || dt >= 0.049 && Math.abs(pV) > 1.2;
        let blow = MO; for (let i = 0; i < HITS.length; i++) blow += 1.1 * MO * HITS[i][1] * bump(p, HITS[i][0], 0.016);   // a real cut drives far more air than its speed alone
        for (let i = 0; i < FLP.length; i++) {
          const o = FLP[i]; body.localToWorld(_fl.copy(o.r));
          if (!jump) { const k = Math.min(1, 9 * dt / Math.max(_fl.distanceTo(o.w), 1e-6)) / dt; fx.fluid.push((_fl.x + o.w.x) * 0.5, (_fl.y + o.w.y) * 0.5, _fl.z - FLOOR_Z, (_fl.x - o.w.x) * k * blow, (_fl.y - o.w.y) * k * blow, (_fl.z - o.w.z) * k * blow, dt); }
          o.w.copy(_fl);
        }
        flInit = true; fx.fluid.step(dt);
      }
      fogT += dt * MO * (1 + 2.4 * agit);
      fu.stir.value.set(stirX, stirY); fu.agit.value = agit;
    }

    // --- camera
    camAt(p, CC); frameShift(p);
    const ov = window.__ktCam;
    if (ov) { CC[0] = ov.look[0]; CC[1] = ov.look[1]; CC[2] = ov.look[2]; CC[3] = 0; CC[4] = ov.dist; CC[5] = ov.az || 0; CC[6] = ov.el || 0; }
    _look.set(CC[0], CC[1], CC[2]);
    _A.copy(frameAt(0).p); body.localToWorld(_A); _B.copy(frameAt(L + 0.31).p); body.localToWorld(_B);
    const perf = sst((p - 0.33) / 0.04) * (1 - sst((op - 0.84) / 0.05));   // 1 while the sword performs
    if (CC[3] > 0.001 && !ov) {                            // follow the middle of the sword, loosely
      _cm.copy(_A).add(_B).multiplyScalar(0.5);
      const la = sst((p - 0.30) / 0.03) * 0.65;           // ...but the camera looks a little AHEAD of it, so it arrives before the blade does
      if (la > 0.001) { targetCh(Math.min(PEND, p + 0.016), TGLA); swordMidAt(TGLA, _la); _cm.lerp(_la, la); }
      _look.lerp(_cm, CC[3]);
      if (!ov) { const hs = perf * MO; _look.x += hs * 0.007 * Math.sin(t * 0.91 + 1.0); _look.y += hs * 0.004 * Math.sin(t * 0.67); _look.z += hs * 0.006 * Math.sin(t * 1.13 + 2.0); }   // a breath of handheld
    }
    if (!ov) _look.z -= 0.42 * sst((p - 0.868) / 0.022) * (1 - sst((p - 0.898) / 0.030));   // the head drops ahead of the vertical cut
    if (!ov) _look.z -= 0.17 * sst((p - 0.665) / 0.03) * (1 - sst((p - 0.80) / 0.03));   // the flat arc passes in front of us: leave it room below
    if (!camInit || Math.abs(p - prevPc) > 0.2) { LS.copy(_look); LV.set(0, 0, 0); camInit = true; }
    prevPc = p;
    if (!ov) {                                             // critically damped glide, so the camera never twitches with the blade
      const wc = 6.8, nn = Math.max(1, Math.ceil(dt / 0.01)), hh = dt / nn;
      for (let q = 0; q < nn; q++) { LV.addScaledVector(_g.copy(_look).sub(LS), wc * wc * hh).multiplyScalar(1 - 2 * wc * hh); LS.addScaledVector(LV, hh); }
      _look.copy(LS);
    }
    let dist = CC[4], az = CC[5] * D2R, el = CC[6] * D2R;
    {                                                      // during the performance the camera backs off just enough to keep the whole sword in frame
      const tight = sst((p - 0.430) / 0.03) * (1 - sst((p - 0.497) / 0.02)) + 0.6 * bump(p, 0.600, 0.014) + 0.6 * bump(p, 0.922, 0.016), flat = sst((p - 0.700) / 0.03) * (1 - sst((p - 0.765) / 0.025));   // leans in on the held breath, and on the follow-through
      const needH = (Math.abs(_A.z - _B.z) + 0.65 - 0.27 * tight) / 0.536, ob = sst((p - 0.505) / 0.03) * (1 - sst((op - 0.80) / 0.05)), spanX = mixf(Math.abs(_A.x - _B.x), Math.abs((_A.x - _B.x) * Math.cos(az) + (_A.y - _B.y) * Math.sin(az)), ob), needW = (spanX + 0.38 - 0.14 * tight) / (0.536 * Math.max(camera.aspect, 0.4));
      const fitW = sst((p - 0.33) / 0.04) * (1 - sst((op - 0.84) / 0.04));
      const fit = clampf(Math.max(needH, needW, 1.3 - 0.2 * tight, 2.25 * flat), 1.1, 3.2);
      if (!ov) { if (!camInit2) { fitS = fit; camInit2 = true; } fitS += (fit - fitS) * Math.min(1, dt * 5); dist = dist + (Math.max(dist * 0.55, fitS) - dist) * fitW; }
    }
    if (!ov) dist *= 1 - 0.035 * Math.min(1, agit);         // the camera leans in a touch while the blade is fast, and eases back out
    if (!ov) {
      az += -mouse.x * 0.05 * MO + 0.02 * Math.sin(t * 0.21); el += -mouse.y * 0.03 * MO;
      // portrait / narrow screens: pull back so the sweeps and the lying blade still fit
      const wide = clampf(1.25 / camera.aspect, 1, 2.4) - 1;
      dist *= 1 + wide * (0.42 * sst((p - 2.0) / 0.1) * (1 - sst((p - 2.26) / 0.1)) + 0.30 + 0.38 * sst((p - 0.515) / 0.03) * (1 - sst((op - 0.70) / 0.2)) + 0.70 * sst((op - 0.70) / 0.2) * (1 - 0.65 * sst((op - 0.95) / 0.05)));
    }
    if (!ov) {                                             // the distance glides on its own spring: the pull-backs and the fit never jerk the camera
      if (!distInit || Math.abs(p - prevPd) > 0.2) { distS = dist; distV = 0; distInit = true; }
      prevPd = p;
      const wd = 4.2 - 0.6 * sst((p - 0.30) / 0.04), nn2 = Math.max(1, Math.ceil(dt / 0.008)), h2 = dt / nn2;
      for (let q = 0; q < nn2; q++) { distV += (wd * wd * (dist - distS) - 2 * wd * distV) * h2; distS += distV * h2; }
      dist = distS;
    }
    let fov = 30;
    if (!ov) {                                             // each stroke: a slow push while the blade waits, the lens opens as it goes, and the camera is thrown in where it bites
      let zk = 1, wd = 0;
      for (let i = 0; i < SHOTS.length; i++) { const q = SHOTS[i]; zk -= 0.12 * bump(p, q[0] - 0.004, 0.013) + 0.17 * q[3] * bump(p, q[2] + 0.008, 0.013); zk += 0.05 * bump(p, q[1], 0.010); wd += bump(p, q[1] + 0.006, 0.017); }
      zk += 0.20 * bump(p, 0.750, 0.014);
      fov = 30 + 13 * Math.min(1, wd) * MO;
      dist *= zk * Math.tan(15 * D2R) / Math.tan(fov * 0.5 * D2R);   // wider AND closer: same framing, far deeper perspective
      // a whip of the head toward where the tip is going
      const wp = 0.16 * Math.min(1, wd) * MO; if (wp > 0.001) { targetCh(Math.min(PEND, p + 0.010), TGLA); poseFrom(TGLA, _lp, _lq); _la.copy(P_TIP).applyQuaternion(_lq).add(_lp); _look.lerp(_la, wp); }
    }
    if (Math.abs(camera.fov - fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); }
    // --- the travelling along the blade: close to the steel, from just above the guard up to the kissaki, during the held breath;
    //     then the camera lets go of the tip and pulls back into the cut. Entirely in the free phase (the draw is untouched).
    let gwt = 0, ge = 0;
    if (!ov) {
      gwt = sst((p - GLIDE_IN0) / (GLIDE_IN1 - GLIDE_IN0)) * (1 - sst((p - GLIDE_OUT0) / (GLIDE_OUT1 - GLIDE_OUT0)));
      if (gwt > 0.001) {
        const u = clampf((p - GLIDE_S0) / (GLIDE_S1 - GLIDE_S0), 0, 1);
        ge = 0.5 * sst(u) + 0.5 * u;                          // a dolly: eased at the ends, nearly constant in between
        // the camera rides alongside the blade (a little to the side of the flat), the look point runs AHEAD of it up the steel:
        // a low, raking view with the perspective of the blade closing in on the tip; at the end the two meet at the kissaki
        if (p <= GLIDE_S1 + 0.001) { _hp.copy(body.position); _hq.copy(body.quaternion); }   // the camera rides with the blade up to the wind-up; then it stays where it was while the blade swings away
        const rr0 = mixf(GLIDE_R0, GLIDE_R1, ge), pitch = (45 + 12 * Math.sin(Math.PI * ge) - 10 * ge) * D2R;     // the view keeps looking up the steel, a little less steeply at the end
        const ac = mixf(L + 0.02, 0.153, ge), al = Math.max(ac - rr0 * Math.tan(pitch), 0.02);
        _gp.copy(frameAt(al).p).applyQuaternion(_hq).add(_hp);  // where we look
        _gc.copy(frameAt(ac).p).applyQuaternion(_hq).add(_hp);  // where the camera is (before the side offset)
        _gn.set(0, 0, 1).applyQuaternion(_hq);                 // the flat of the blade
        const azN = Math.atan2(_gn.x, -_gn.y) + GLIDE_AZ * D2R;
        const wide2 = clampf(1.25 / camera.aspect, 1, 2.4) - 1;
        const rr = mixf(GLIDE_R0, GLIDE_R1, ge) * (1 + 0.20 * wide2);
        _gc.x += Math.sin(azN) * rr; _gc.y -= Math.cos(azN) * rr; _gc.z += mixf(0.00, 0.02, ge);
        _gq.copy(_gc).sub(_gp);
        const gd = _gq.length(), gaz = Math.atan2(_gq.x, -_gq.y), gel = Math.asin(clampf(_gq.z / gd, -1, 1));
        const hs = MO * gd;                                   // handheld, in proportion to the distance
        const uo = clampf((p - GLIDE_OUT0) / (GLIDE_OUT1 - GLIDE_OUT0), 0, 1), so = sst(uo);   // the exit: the camera lets go of the held frame quickly, to find the sword again
        const wl = p < GLIDE_OUT0 ? gwt : (1 - so) * (1 - so), wdd = p < GLIDE_OUT0 ? gwt : (1 - so) * (1 - so) * (1 - so);
        _look.lerp(_gp, wl);
        _look.x += wl * hs * 0.010 * Math.sin(t * 1.3 + 0.7); _look.z += wl * hs * 0.008 * Math.sin(t * 1.7 + 2.1);
        dist = Math.exp(mixf(Math.log(dist), Math.log(gd), wdd)); az = mixf(az, gaz, wl); el = mixf(el, gel, wl);
      }
    }
    camera.position.set(_look.x + dist * Math.sin(az) * Math.cos(el), _look.y - dist * Math.cos(az) * Math.cos(el), _look.z + dist * Math.sin(el));
    if (!ov && op > 0.5 && camera.position.z < 0.14) camera.position.z = 0.14;   // never through the floor
    camera.lookAt(_look);
    let shk = 0;                                           // the impact travels into the camera: a short, dry jolt
    if (!ov) {
      for (let i = 0; i < HITS.length; i++) { const u = (p - HITS[i][0]) / 0.022; if (u > 0 && u < 1) shk += HITS[i][1] * Math.exp(-3.5 * u) * Math.sin(u * 26) * (1 - u); }
      shk *= MO; camera.position.z += shk * 0.011 * dist; camera.position.x += shk * 0.005 * dist;
    }
    if (!ov) {                                             // the horizon tilts into each cut and settles after it
const roll = 0.10 * bump(p, 0.557, 0.018) - 0.09 * bump(p, 0.643, 0.018) + 0.11 * bump(p, 0.746, 0.020) - 0.05 * bump(p, 0.858, 0.022) + 0.05 * bump(p, 0.890, 0.014) - 0.012 * bump(op, 0.80, 0.035) + perf * MO * 0.0022 * Math.sin(t * 0.8 + 0.3) + shk * 0.010;
      const roll2 = roll + gwt * (-0.30 * Math.pow(1 - ge, 1.3) + 0.02 * ge);
      if (Math.abs(roll2) > 1e-5) camera.rotateZ(roll2);
    }
    camera.updateMatrixWorld();
    {                                                      // the sparkle: a shimmer builds along the glide, then a "ping" at the kissaki as the camera arrives; smaller pings where the strokes bite
      let sI = 0;
      if (!ov) {
        sI = 0.9 * sst((p - 0.468) / 0.03) * (1 - sst((p - 0.506) / 0.02));
        for (let i = 0; i < PINGS.length; i++) sI += PINGS[i][1] * bump(p, PINGS[i][0], PINGS[i][2]);
      }
      spark.visible = sI > 0.02;
      if (spark.visible) {
        const e = edgePt(0.010, -1, 0); body.localToWorld(_sp.copy(e));
        spark.position.copy(_sp); spark.quaternion.copy(camera.quaternion);
        spark.scale.setScalar(0.085 * Math.max(_sp.distanceTo(camera.position), 0.15));
        spark.material.uniforms.I.value = sI;
      }
    }
    if (fx) {
      fx.mb.prepare(dt >= 0.049);
      const u = fx.dof.material.uniforms;
      u.focusZ.value = dist;
      const sc = (fx.composer.renderTarget1.height / 900);
      u.cocScale.value = Math.min(24 / dist, 70) * sc * 0.30 * (1 + 0.55 * perf) * (1 - 0.62 * sst((1.0 - dist) / 0.4) * (1 - perf));   // shallower focus while it performs: the mist melts, the steel stays sharp
      u.maxCoc.value = 9 * sc;
      { const sk = fx.streak; sk.strength = 1.45 * (perf + (1 - perf) * bump(p, 0.906 + XT, 0.02)) * (0.6 + 0.4 * Math.min(1, agit)) * Math.min(1, camera.aspect / 1.3) * (1 - 0.6 * bump(p, 0.85, 0.03)) * (1 - 0.8 * bump(p, 0.625, 0.012) - 0.8 * bump(p, 1.0, 0.02)); sk.enabled = sk.strength > 0.01 && !sk.off; }   // the lens flare only exists in the performance
      fx.fin.uniforms.time.value = clock;
      fx.fog.material.uniforms.time.value = fogT;
    }
  }

  // adaptive quality, measured on the real frame cadence (a GPU-bound page shows up as long gaps between frames, not as CPU time)
  let slowFrames = 0, lastT = 0, warm = 0, shadowLow = false;
  function adapt() {
    const now = performance.now(), d = lastT ? now - lastT : 0;
    lastT = now;
    if (!d || d > 1200) { warm = 0; return; }              // first frame, or the stage was off-screen / the tab was hidden
    if (++warm < 24) return;                               // shader compilation and resizes settle first
    if (d > 27) slowFrames++; else slowFrames = Math.max(0, slowFrames - 1);
    if (slowFrames > 22) {
      slowFrames = 0; warm = 0;
      // degrade gracefully: resolution -> lighter smoke -> no motion blur -> no smoke -> no post-processing
      const fu = fx && fx.fog.material.uniforms;
      if (dpr > 1.3) { dpr = 1.25; resize(); }
      else if (dpr > 1.05) { dpr = 1; resize(); }
      else if (!shadowLow) {
        shadowLow = true;
        [key, top].forEach((l) => { l.shadow.mapSize.set(1024, 1024); if (l.shadow.map) l.shadow.map.dispose(); l.shadow.map = null; if (l.shadow.mapPass) l.shadow.mapPass.dispose(); l.shadow.mapPass = null; });
      }
      else if (fx && fx.fog.enabled && fu.steps.value > 14) { fu.steps.value = 14; }
      else if (fx && !fx.mb.off) { fx.mb.off = true; fx.mb.enabled = false; fx.streak.off = true; fx.streak.enabled = false; }
      else if (fx && fx.fog.enabled) { fx.fog.enabled = false; }
      else if (fx) { try { fx.composer.dispose && fx.composer.dispose(); } catch (e) {} fx = null; renderer.setPixelRatio(1); renderer.setSize(cssW, cssH, false); }
    }
  }

  function render(dt) {
    update(dt || 0.016);
    if (fx) fx.composer.render(dt); else renderer.render(scene, camera);
    adapt();
  }

  return { PMAX, PHERO, PEND, CHP, screenOf, get p() { return pS; }, setProgress, render, resize, camera, scene, renderer, swordRoot, body, sayaPivot, update, get agit() { return agit; }, get fx() { return fx; }, get fov() { return camera.fov; }, frameAt, get ch() { return CH; }, targetCh };
}
