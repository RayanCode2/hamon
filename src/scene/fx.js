// ===== post-processing: depth of field (custom), bloom, film finish, tone-map =====
const DOF_FRAG = `
#include <packing>
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform vec2 resolution;
uniform float focusZ;
uniform float cocScale;
uniform float maxCoc;
uniform float cameraNear;
uniform float cameraFar;
varying vec2 vUv;
float linZ(vec2 uv){ return texture2D(tDepth, uv).x; }
float cocOf(float z){ return min(cocScale * abs(z - focusZ) / max(z, 1e-3), maxCoc); }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main(){
  vec4 base = texture2D(tDiffuse, vUv);
  float zc = linZ(vUv);
  float cc = cocOf(zc);
  float R = cc;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398;
    vec2 o = vec2(cos(a), sin(a)) * maxCoc * 0.6 / resolution;
    R = max(R, cocOf(linZ(vUv + o)));
  }
  vec3 acc = base.rgb; float wsum = 1.0;
  if (R > 0.5) {
    float rot = ign(gl_FragCoord.xy) * 6.2831853;
    const int N = 30;
    for (int i = 0; i < N; i++) {
      float fi = float(i) + 0.5;
      float r = R * sqrt(fi / float(N));
      float a = fi * 2.39996323 + rot;
      vec2 uv = vUv + vec2(cos(a), sin(a)) * r / resolution;
      float zs = linZ(uv);
      float cs = cocOf(zs);
      float behind = step(zc * 1.012, zs);
      float wFront = smoothstep(r - 1.0, r + 0.5, cs);   // nearer / same-depth sample: its own blur disc reaches us
      float wBack  = smoothstep(r - 1.0, r + 0.5, cc);   // farther sample: only our own blur disc may reach it
      float w = mix(wFront, wBack, behind);
      acc += texture2D(tDiffuse, uv).rgb * w; wsum += w;
    }
  }
  gl_FragColor = vec4(acc / wsum, base.a);
}`;

const FOG_SCALE = 0.6;   // fog is ray-marched below full resolution

const FOG_FRAG = `
uniform sampler2D tDepth;
uniform sampler3D tNoise;
uniform sampler3D tFlow;
uniform mat4 projInv;
uniform mat4 camWorld;
uniform vec3 camPos;
uniform float time;
uniform float strength;
uniform float steps;
uniform vec3 keyPos;
uniform vec3 keyDir;
uniform vec3 core;
uniform vec3 keyCol;
uniform vec3 ambCol;
uniform vec3 rimDir;
uniform vec3 rimCol;
uniform vec3 swA;
uniform vec3 swB;
uniform vec3 glintPos;
uniform float glintI;
uniform vec2 wind;
uniform vec2 stir;
uniform float agit;
uniform sampler2D tFluid;
uniform vec3 fluidBox;                                        // centre x, y, size
uniform float sigM;
uniform float haze;
varying vec2 vUv;

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 flowAt(vec3 q){ return texture(tFlow, q).rgb * 2.0 - 1.0; }
float nz(vec3 q){ return texture(tNoise, q).r; }

// ---- low ground mist
// A thin veil lies everywhere on the floor; banks rise out of it, rounded where they are thick, torn into filaments where they thin out.
const float FLOOR = -0.045;
float radial(vec2 p){ return 1.0 - smoothstep(1.1, 3.1, length(p - core.xy)); }
vec4 airAt(vec2 p){ return texture2D(tFluid, (p - fluidBox.xy) / fluidBox.z + 0.5); }   // where the mist here came from (xy), how much is left (z), how far it is thrown up (w)
vec3 warp(vec3 p, vec4 fl){
  vec3 w = flowAt(p * 0.50 + vec3(time * 0.009 + stir.x * 0.16, time * 0.007 + stir.y * 0.16, time * 0.004));
  vec3 q = p + w * vec3(0.20, 0.20, 0.05) * (1.0 + 0.5 * agit);
  q.xy += fl.xy;
  return q;
}
float shape(vec3 q, float h, vec4 fl, out float n, out float top){       // the large forms only: cheap enough to be sampled again toward the light
  vec2 dr = vec2(0.030, 0.012) * time + wind * 0.4 + stir;
  n = nz(vec3((q.xy - dr) * 0.55, q.z * 0.9 - time * 0.004));
  float m = nz(vec3((q.xy - dr * 1.4) * 1.45, q.z * 2.0 - time * 0.012) + 0.31);
  top = min((0.13 + 0.34 * smoothstep(0.34, 0.80, n)) * (1.0 + 1.5 * fl.w), 0.60);
  float d = n * 0.60 + m * 0.40 + clamp(fl.z - 1.0, -0.8, 0.9) * 0.20 + fl.w * 0.07;
  float x = h / top;
  return d - 0.425 - x * x * 0.32;                              // domed tops
}
float lo(vec3 p){                                              // density without its fine detail
  float h = p.z - FLOOR; if (h < 0.0) return 0.0;
  vec4 fl = airAt(p.xy); float n, top;
  return smoothstep(0.0, 0.26, shape(warp(p, fl), h, fl, n, top)) * (1.0 - smoothstep(0.55 * top, top * 1.15, h)) * min(fl.z, 1.7);
}
float mist(vec3 p){
  float h = p.z - FLOOR;
  if (h < 0.0) return 0.0;
  float R = radial(p.xy); if (R < 0.002) return 0.0;
  vec4 fl = airAt(p.xy); float n, top;
  vec3 q = warp(p, fl);
  float d = shape(q, h, fl, n, top);
  float veil = exp(-h * 17.0) * (0.10 + 0.34 * n) * clamp(fl.z, 0.0, 1.4);
  if (d < -0.10) return veil * R;
  // the detail is carried only part of the way by the wake, so it never stretches into marbling
  vec3 k = q; k.xy -= fl.xy * 0.62;
  vec2 dr = vec2(0.030, 0.012) * time + wind * 0.4 + stir;
  vec3 c = flowAt(k * 1.7 + vec3(-time * 0.013, time * 0.010, time * 0.016)) * 0.050;
  vec2 g1 = texture(tNoise, vec3((k.xy - dr * 1.7) * 2.6, k.z * 3.4 - time * 0.022) + c * 2.6 + 0.67).rg;
  vec2 g2 = texture(tNoise, vec3((k.xy - dr * 2.0) * 6.3, k.z * 7.2 - time * 0.040) + c * 6.3 + 0.13).rg;
  float det = g1.g * 0.62 + g2.g * 0.38, bil = g1.r * 0.6 + g2.r * 0.4;
  float edge = 1.0 - smoothstep(0.0, 0.30, d);                 // 1 on the borders of a bank, 0 in its heart
  float up = smoothstep(0.15, 0.95, h / top);
  d += (bil - 0.5) * 0.20 - (1.0 - det) * (0.05 + 0.17 * edge + 0.12 * up) + 0.045;
  float bank = smoothstep(-0.02, 0.36, d); bank *= 0.55 + 0.45 * bank;
  bank *= (1.0 - smoothstep(0.50 * top, 1.15 * top, h)) * clamp(fl.z, 0.0, 1.7) * (0.70 + 0.60 * det);
  return (bank + veil) * R;
}
float segDist2(vec3 p1, vec3 q1, vec3 p2, vec3 q2){          // squared distance between two segments
  vec3 d1 = q1 - p1, d2 = q2 - p2, r = p1 - p2;
  float a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r), c = dot(d1, r), b = dot(d1, d2);
  float den = a * e - b * b;
  float s = den > 1e-8 ? clamp((b * f - c * e) / den, 0.0, 1.0) : 0.0;
  float t = (b * s + f) / e;
  if (t < 0.0) { t = 0.0; s = clamp(-c / a, 0.0, 1.0); }
  else if (t > 1.0) { t = 1.0; s = clamp((b - c) / a, 0.0, 1.0); }
  vec3 c1 = p1 + d1 * s, c2 = p2 + d2 * t;
  return dot(c1 - c2, c1 - c2);
}
vec3 closeXY(vec2 p, vec3 a, vec3 b){                          // closest point of the sword to p, seen from above, and its height
  vec2 ab = b.xy - a.xy; float t = clamp(dot(p - a.xy, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
  return a + (b - a) * t;
}
float hg(float g, float c){ float g2 = g * g; return (1.0 - g2) / (12.566 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
float phaseF(float c){ return mix(hg(-0.15, c), hg(0.55, c), 0.55); }

void main(){
  float zl = texture2D(tDepth, vUv).x;                       // linear view-space depth (metres)
  vec4 vf = projInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vf /= vf.w;
  vec3 wp = (camWorld * vec4(vf.xyz / -vf.z * zl, 1.0)).xyz;
  vec3 ro = camPos;
  vec3 rd = normalize(wp - ro);
  float D = min(length(wp - ro), 7.0);
  float zmin = FLOOR, zmax = 0.62;
  float tA = 0.0, tB = D;
  if (abs(rd.z) > 1e-4) {
    float t1 = (zmin - ro.z) / rd.z, t2 = (zmax - ro.z) / rd.z;
    tA = max(min(t1, t2), 0.0); tB = min(max(t1, t2), D);
  } else if (ro.z < zmin || ro.z > zmax) { tB = 0.0; }
  vec3 L = vec3(0.0); float T = 1.0;
  if (tB > tA) {
    float dt = (tB - tA) / steps;
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));   // interleaved: the 3x3 filter below averages it out
    for (int i = 0; i < 48; i++) {
      if (float(i) >= steps) break;
      float t = tA + (float(i) + jit) * dt;
      vec3 p = ro + rd * t;
      vec3 cp = closeXY(p.xy, swA, swB);
      float rhoM = mist(p);
      // the mist stays off the steel when the blade is down in it; a blade high above leaves it alone (its wake is in the fluid)
      float low = exp(-max(cp.z - 0.12, 0.0) * 3.5);
      rhoM *= 1.0 - low * 0.88 * (1.0 - smoothstep(0.03, 0.26, length(p.xy - cp.xy)));
      float rho = rhoM * sigM + haze * (1.0 - smoothstep(0.0, 0.55, p.z - FLOOR));
      if (rho > 0.004) {
        // --- light: warm key (spot cone, shadowed by the mist itself and by the sword), cool light from behind, glint, sky fill
        vec3 toK = keyPos - p; float dK = length(toK); vec3 lk = toK / dK;
        float cone = smoothstep(0.74, 0.97, dot(-lk, keyDir));
        float od = 0.0, oc = 0.0;
        if (rhoM > 0.015) {                                    // march a little way toward the lamp, and straight up for the sky
          od = (lo(p + lk * 0.055) * 0.075 + lo(p + lk * 0.150) * 0.130) * sigM * 3.0 + rhoM * 0.02 * sigM;
          oc = lo(p + vec3(0.03, 0.05, 0.10)) * 0.30 * sigM;
        }
        float sh = smoothstep(0.010, 0.060, sqrt(segDist2(p, keyPos, swA, swB)));
        float cs = dot(rd, lk);
        // light scattered once is sharp; light scattered many times is soft and gets deeper
        float lit = exp(-od) * phaseF(cs) + 0.42 * exp(-od * 0.28) * 0.0796;
        lit *= mix(1.0, 1.0 - exp(-rhoM * 7.0 - od * 2.0), 0.45);                  // thin borders glow less than full ones
        vec3 sc = keyCol * vec3(1.04, 1.0, 0.95) * (cone * lit * 1.12 * mix(0.25, 1.0, sh));
        float rimMask = 1.0 - smoothstep(0.5, 2.0, length(p.xy - core.xy));
        sc += rimCol * vec3(0.90, 1.0, 1.10) * (phaseF(dot(rd, rimDir)) * rimMask * exp(-oc * 0.8) * 0.95);
        vec3 gd = p - glintPos;
        sc += vec3(1.0, 0.94, 0.84) * (glintI * 0.5 / (0.05 + 9.0 * dot(gd, gd)));
        sc += ambCol * vec3(0.62, 0.72, 0.86) * ((1.0 - smoothstep(0.6, 2.4, length(p.xy - core.xy))) * (0.22 + 0.78 * exp(-oc * 1.3)));
        float a = 1.0 - exp(-rho * dt);
        L += T * a * sc;
        T *= 1.0 - a;
        if (T < 0.03) break;
      }
    }
  }
  float a = 1.0 - T;
  float aa = min(a, 0.9);
  float k = aa / max(a, 1e-4);
  gl_FragColor = vec4(L * k * strength, aa * strength);        // premultiplied, composited at full resolution below
}`;

const FOGCOMP_FRAG = `
uniform sampler2D tDiffuse;
uniform sampler2D tFog;
uniform vec2 fogTexel;
varying vec2 vUv;
void main(){
  vec4 b = texture2D(tDiffuse, vUv);
  vec2 o = fogTexel * 1.0;                         // tent blur: hides the ray-march jitter, smoke is soft anyway
  vec4 f = vec4(0.0); float ws = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { float w = exp(-float(x * x + y * y) * 0.42); f += texture2D(tFog, vUv + vec2(float(x), float(y)) * o) * w; ws += w; }
  f /= ws;
  vec3 src = min(b.rgb, vec3(7.0));                  // tame HDR fireflies (a sparkle on the edge) before the bloom spreads them into a blob
  gl_FragColor = vec4(src * (1.0 - f.a) + f.rgb, b.a);
}`;

const SHARP_FRAG = `
uniform sampler2D tDiffuse;
uniform vec2 resolution;
uniform float amount;
uniform float contrast;
varying vec2 vUv;
void main(){
  vec2 px = 1.0 / resolution;
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  vec3 a = texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb;
  vec3 b = texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb;
  vec3 d = texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb;
  vec3 e = texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb;
  vec3 lo = min(min(a, b), min(min(d, e), c)), hi = max(max(a, b), max(max(d, e), c));
  vec3 s = c + (c - 0.25 * (a + b + d + e)) * amount;
  s = clamp(s, lo - 0.05, hi + 0.05);                 // keep halos off hard edges
  s = clamp(s, 0.0, 1.0);
  s = mix(s, s * s * (3.0 - 2.0 * s), contrast);       // gentle S-curve
  // triangular dither, one 8-bit step: no banding in the dark gradients and in the mist
  vec3 q = fract(vec3(gl_FragCoord.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33);
  float n1 = fract((q.x + q.y) * q.z), n2 = fract((q.y + q.z) * q.x + 0.37);
  s += (n1 + n2 - 1.0) / 255.0;
  gl_FragColor = vec4(s, 1.0);
}`;

const FIN_FRAG = `
uniform sampler2D tDiffuse;
uniform vec2 resolution;
uniform float time;
uniform float vignette;
uniform float grain;
uniform float ca;
varying vec2 vUv;
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec2 d = vUv - 0.5;
  vec3 col;
  col.r = texture2D(tDiffuse, vUv + d * ca).r;
  col.g = texture2D(tDiffuse, vUv).g;
  col.b = texture2D(tDiffuse, vUv - d * ca).b;
  float asp = resolution.x / resolution.y;
  float r = length(d * vec2(asp * 0.62, 1.0));
  col *= 1.0 - vignette * smoothstep(0.26, 0.92, r);
  float n = hash(gl_FragCoord.xy + fract(time) * 91.7) + hash(gl_FragCoord.yx * 1.37 + fract(time * 1.3) * 57.1) - 1.0;
  col *= 1.0 + n * grain;
  gl_FragColor = vec4(col, 1.0);
}`;


// ---- per-object motion blur: velocity of the sword (screen space) -> dilated -> directional gather
const VEL_VS = `uniform mat4 prevMVP; varying vec4 vCur; varying vec4 vPrev;
void main(){ vec4 p = vec4(position, 1.0); vCur = projectionMatrix * modelViewMatrix * p; vPrev = prevMVP * p; gl_Position = vCur; }`;
const VEL_FS = `varying vec4 vCur; varying vec4 vPrev;
void main(){ vec2 a = vCur.xy / vCur.w; vec2 b = vPrev.xy / max(vPrev.w, 0.02); gl_FragColor = vec4((a - b) * 0.5, 0.0, 1.0); }`;
const MB_DOWN_FS = `uniform sampler2D tVel; uniform vec2 texel; varying vec2 vUv;
void main(){
  vec2 best = vec2(0.0); float bl = -1.0;
  for (int i = 0; i < 4; i++){
    vec2 o = vec2(i < 2 ? -0.5 : 0.5, (i == 0 || i == 2) ? -0.5 : 0.5) * texel;
    vec2 v = texture2D(tVel, vUv + o).xy; float l = dot(v, v); if (l > bl){ bl = l; best = v; }
  }
  gl_FragColor = vec4(best, 0.0, 1.0);
}`;
const MB_DILATE_FS = `uniform sampler2D tVel; uniform vec2 stepUv; varying vec2 vUv;
void main(){
  vec2 best = vec2(0.0); float bl = -1.0;
  for (int i = -12; i <= 12; i++){ vec2 v = texture2D(tVel, vUv + stepUv * float(i)).xy; float l = dot(v, v); if (l > bl){ bl = l; best = v; } }
  gl_FragColor = vec4(best, 0.0, 1.0);
}`;
const MB_BLUR_FS = `uniform sampler2D tDiffuse; uniform sampler2D tVel; uniform vec2 resolution; uniform float shutter; uniform float maxPx; varying vec2 vUv;
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec2 v = texture2D(tVel, vUv).xy * shutter;
  float px = length(v * resolution);
  if (px < 1.0){ gl_FragColor = texture2D(tDiffuse, vUv); return; }
  v *= min(1.0, maxPx / px);
  float j = h12(gl_FragCoord.xy) - 0.5;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 18; i++){ float t = (float(i) + 0.5 + j) / 18.0 - 0.5; acc += min(texture2D(tDiffuse, vUv + v * t).rgb, vec3(7.0)); }
  gl_FragColor = vec4(acc / 18.0, 1.0);
}`;

// ---- anamorphic streak: the brightest glints stretch into a long horizontal blue flare, like through a cinema lens
const STK_BRIGHT_FS = `uniform sampler2D tDiffuse; uniform float thr; uniform vec2 px; varying vec2 vUv;
vec3 tap(vec2 o){ return min(texture2D(tDiffuse, vUv + o * px).rgb, vec3(6.0)); }
vec3 box(vec2 o){ return 0.25 * (tap(o + vec2(-1.5,-0.5)) + tap(o + vec2(1.5,-0.5)) + tap(o + vec2(-1.5,0.5)) + tap(o + vec2(1.5,0.5))); }
void main(){
  vec3 c = box(vec2(0.0));
  float l = max(c.r, max(c.g, c.b));
  // only POINT-like highlights feed the streak: a long bright line (the edge of the blade) is as bright above and below, a sparkle is not
  float nb = 0.0;
  for (int i = 0; i < 8; i++){ float a = float(i) * 0.7853982 + 0.3927; vec3 q = tap(vec2(cos(a), sin(a)) * 13.0); nb = max(nb, max(q.r, max(q.g, q.b))); }
  vec3 u = tap(vec2(0.0, 11.0)), d = tap(vec2(0.0, -11.0)); nb = max(nb, max(max(u.r, max(u.g, u.b)), max(d.r, max(d.g, d.b))));
  float iso = max(l - 0.85 * nb, 0.0);
  gl_FragColor = vec4(c * (iso / max(l, 1e-3)) * smoothstep(thr, thr + 2.6, iso), 1.0);
}`;
const STK_V_FS = `uniform sampler2D tSrc; uniform vec2 stepUv; varying vec2 vUv;
void main(){ gl_FragColor = vec4(0.25 * texture2D(tSrc, vUv - stepUv).rgb + 0.5 * texture2D(tSrc, vUv).rgb + 0.25 * texture2D(tSrc, vUv + stepUv).rgb, 1.0); }`;
const STK_DOWN_FS = `uniform sampler2D tSrc; uniform float sx; varying vec2 vUv;
void main(){
  vec3 a = vec3(0.0);
  a += (texture2D(tSrc, vUv + vec2(-0.5 * sx, 0.0)).rgb + texture2D(tSrc, vUv + vec2(0.5 * sx, 0.0)).rgb) * 0.26;
  a += (texture2D(tSrc, vUv + vec2(-1.5 * sx, 0.0)).rgb + texture2D(tSrc, vUv + vec2(1.5 * sx, 0.0)).rgb) * 0.16;
  a += (texture2D(tSrc, vUv + vec2(-2.5 * sx, 0.0)).rgb + texture2D(tSrc, vUv + vec2(2.5 * sx, 0.0)).rgb) * 0.08;
  gl_FragColor = vec4(a, 1.0);
}`;
const STK_COMP_FS = `uniform sampler2D tDiffuse; uniform sampler2D t0; uniform sampler2D t1; uniform sampler2D t2; uniform sampler2D t3; uniform sampler2D t4; uniform sampler2D t5;
uniform float strength; uniform vec3 tintA; uniform vec3 tintB; varying vec2 vUv;
float lum(vec3 c){ return dot(c, vec3(0.3333)); }
void main(){
  vec3 b = texture2D(tDiffuse, vUv).rgb;
  // the near part of the streak is hot (white-blue), the far part cools into a deep blue: sum of the 6 horizontal scales
  vec3 s = vec3(0.0);
  s += lum(texture2D(t0, vUv).rgb) * 0.95 * mix(tintA, tintB, 0.0);
  s += lum(texture2D(t1, vUv).rgb) * 1.05 * mix(tintA, tintB, 0.2);
  s += lum(texture2D(t2, vUv).rgb) * 1.10 * mix(tintA, tintB, 0.4);
  s += lum(texture2D(t3, vUv).rgb) * 1.05 * mix(tintA, tintB, 0.6);
  s += lum(texture2D(t4, vUv).rgb) * 0.95 * mix(tintA, tintB, 0.8);
  s += lum(texture2D(t5, vUv).rgb) * 0.85 * mix(tintA, tintB, 1.0);
  gl_FragColor = vec4(b + s * strength, 1.0);
}`;

// ---- the air over the floor: a small 2D fluid (semi-Lagrangian, vorticity confinement, partial projection: some of the air escapes upwards)
// driven by the blade itself. It carries the mist: displacement of the noise, amount left, height.
function makeFloorFluid(THREE) {
  const N = 80, NN = N * N, SIZE = 5.6, H = SIZE / N, CX = 0.1, CY = 0;
  const F = () => new Float32Array(NN);
  let u = F(), v = F(), dx = F(), dy = F(), m = F().fill(1), l = F(), a = F(), b = F(), c = F(), d = F(), e = F(), g = F();
  const pr = F(), div = F(), w = F(), out = new Uint16Array(NN * 4);
  const f32 = new Float32Array(1), i32 = new Int32Array(f32.buffer);
  const half = (x) => { f32[0] = x; const q = i32[0], sg = (q >> 16) & 0x8000, ex = ((q >> 23) & 255) - 112, mt = q & 0x7fffff; if (ex <= 0) return sg; if (ex >= 31) return sg | 0x7bff; return sg | (ex << 10) | (mt >> 13); };
  const tex = new THREE.DataTexture(out, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const upload = () => { for (let k = 0; k < NN; k++) { out[k * 4] = half(dx[k]); out[k * 4 + 1] = half(dy[k]); out[k * 4 + 2] = half(m[k]); out[k * 4 + 3] = half(l[k]); } tex.needsUpdate = true; };
  upload();
  let energy = 0;
  // one moving point of the blade: position, velocity (m/s), its height above the floor
  function push(x, y, h, vx, vy, vz, dt) {
    const near = Math.exp(-Math.max(h, 0) / 0.62), rad = 0.13 + 0.16 * Math.min(h, 1.2), sp = Math.hypot(vx, vy, vz);
    if (sp * near < 0.05) return;
    energy = Math.max(energy, sp * near);
    const down = Math.max(0, -vz) * near * (1 + 5 * Math.exp(-h / 0.10)), gx = (x - CX) / H + N / 2 - 0.5, gy = (y - CY) / H + N / 2 - 0.5, R = Math.ceil(rad * 2.4 / H);
    const mix = 1 - Math.exp(-dt * 16);
    for (let j = Math.max(1, Math.floor(gy - R)); j <= Math.min(N - 2, gy + R); j++) for (let i = Math.max(1, Math.floor(gx - R)); i <= Math.min(N - 2, gx + R); i++) {
      const ox = (i - gx) * H, oy = (j - gy) * H, r2 = (ox * ox + oy * oy) / (rad * rad), q = Math.exp(-r2) , k = j * N + i; if (q < 0.004) continue;
      const rr = Math.sqrt(ox * ox + oy * oy) + 1e-4, ro = Math.sqrt(r2) * q * 2.3 * Math.min(down, 5);
      u[k] += (vx * near * q * 0.8 + ox / rr * ro) * mix; v[k] += (vy * near * q * 0.8 + oy / rr * ro) * mix;
      l[k] = Math.min(1.1, l[k] + (sp * near * 0.22 * Math.sqrt(r2) * q + ro * 0.26) * mix);              // thrown up on the borders of the wake
      m[k] *= 1 - Math.min(0.5, (sp * near * 0.12 + down * 0.12) * q * mix);                                  // blown out of the middle
    }
  }
  const samp = (A, x, y) => { x = x < 0.5 ? 0.5 : x > N - 1.5 ? N - 1.5 : x; y = y < 0.5 ? 0.5 : y > N - 1.5 ? N - 1.5 : y; const i = x | 0, j = y | 0, p = x - i, q = y - j, k = j * N + i; return (A[k] * (1 - p) + A[k + 1] * p) * (1 - q) + (A[k + N] * (1 - p) + A[k + N + 1] * p) * q; };
  let rest = true;
  function step(dt) {
    if (energy > 0.05) rest = false; energy = 0;
    if (rest) return;
    // curls: give back to the small eddies what the grid smooths away
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; w[k] = (v[k + 1] - v[k - 1] - u[k + N] + u[k - N]) * 0.5 / H; const sp = Math.hypot(u[k], v[k]); if (sp > 4) { u[k] *= 4 / sp; v[k] *= 4 / sp; } }
    for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) { const k = j * N + i, gx = Math.abs(w[k + 1]) - Math.abs(w[k - 1]), gy = Math.abs(w[k + N]) - Math.abs(w[k - N]), n = Math.hypot(gx, gy) + 1e-3, s = 0.42 * H * w[k] * dt * 9; u[k] += gy / n * s; v[k] -= gx / n * s; }
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; div[k] = (u[k + 1] - u[k - 1] + v[k + N] - v[k - N]) * 0.5 / H; }
    for (let q = 0; q < 14; q++) for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; pr[k] = (pr[k - 1] + pr[k + 1] + pr[k - N] + pr[k + N] - div[k] * H * H) * 0.25; }
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; u[k] -= 0.62 * (pr[k + 1] - pr[k - 1]) * 0.5 / H; v[k] -= 0.62 * (pr[k + N] - pr[k - N]) * 0.5 / H; }
    const kv = Math.exp(-dt / 1.15), kd = Math.exp(-dt / 2.6), km = Math.exp(-dt / 2.8), kl = Math.exp(-dt / 1.3); let mx = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i, x = i - u[k] * dt / H, y = j - v[k] * dt / H, ed = Math.min(1, Math.min(i, j, N - 1 - i, N - 1 - j) / 6);
      a[k] = samp(u, x, y) * kv * ed; b[k] = samp(v, x, y) * kv * ed;
      c[k] = (samp(dx, x, y) - u[k] * dt) * kd * ed; d[k] = (samp(dy, x, y) - v[k] * dt) * kd * ed;
      const dv = Math.max(-4, Math.min(4, div[k] * 0.4)); e[k] = 1 + (Math.min(1.9, Math.max(0.03, samp(m, x, y) * (1 - dv * dt))) - 1) * km * ed; g[k] = samp(l, x, y) * kl * ed;
      mx = Math.max(mx, Math.abs(c[k]) + Math.abs(d[k]), Math.abs(e[k] - 1), g[k]);
    }
    for (const A of [c, d, e, g]) for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; A[k] += (0.25 * (A[k - 1] + A[k + 1] + A[k - N] + A[k + N]) - A[k]) * Math.min(0.5, dt * 14); }
    let z; z = u; u = a; a = z; z = v; v = b; b = z; z = dx; dx = c; c = z; z = dy; dy = d; d = z; z = m; m = e; e = z; z = l; l = g; g = z;
    if (mx < 0.002) { rest = true; dx.fill(0); dy.fill(0); m.fill(1); l.fill(0); u.fill(0); v.fill(0); }
    upload();
  }
  return { tex, push, step, box: [CX, CY, SIZE] };
}

function createFX(THREE, renderer, scene, camera, w, h, dpr, quality, mbRoots) {
  const pw = Math.max(2, Math.round(w * dpr)), ph = Math.max(2, Math.round(h * dpr));
  const depthTex = new THREE.DepthTexture(pw, ph);
  const rt = new THREE.WebGLRenderTarget(pw, ph, { type: THREE.HalfFloatType, samples: quality.msaa, depthTexture: depthTex });
  const composer = new THREE.EffectComposer(renderer, rt);
  composer.setPixelRatio(1);   // sizes below are already in device pixels
  composer.addPass(new THREE.RenderPass(scene, camera));
  // scene depth -> linear metres in its own target (the scene buffers get re-used as outputs, so they can't be sampled safely)
  const depthRT = new THREE.WebGLRenderTarget(pw, ph, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  class DepthPass extends THREE.Pass {
    constructor() {
      super();
      this.needsSwap = false;
      this.material = new THREE.ShaderMaterial({
        uniforms: { tDepth: { value: null }, cameraNear: { value: camera.near }, cameraFar: { value: camera.far } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: '#include <packing>\nuniform sampler2D tDepth; uniform float cameraNear; uniform float cameraFar; varying vec2 vUv;\nvoid main(){ float d = texture2D(tDepth, vUv).x; gl_FragColor = vec4(-perspectiveDepthToViewZ(d, cameraNear, cameraFar), 0.0, 0.0, 1.0); }',
        depthTest: false, depthWrite: false,
      });
      this.quad = new THREE.FullScreenQuad(this.material);
    }
    setSize(w, h) { depthRT.setSize(w, h); }
    render(renderer, writeBuffer, readBuffer) {
      const u = this.material.uniforms;
      u.tDepth.value = readBuffer.depthTexture; u.cameraNear.value = camera.near; u.cameraFar.value = camera.far;
      renderer.setRenderTarget(depthRT);
      this.quad.render(renderer);
    }
    dispose() { this.material.dispose(); this.quad.dispose(); depthRT.dispose(); }
  }
  composer.addPass(new DepthPass());
  const shared = { depth: depthRT.texture };

  class FogPass extends THREE.Pass {
    constructor() {
      super();
      this.noise = makeSmokeVolume(THREE, 64);
      this.flow = makeFlowVolume(THREE, 32);
      this.fogRT = new THREE.WebGLRenderTarget(Math.max(2, Math.round(pw * FOG_SCALE)), Math.max(2, Math.round(ph * FOG_SCALE)), { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
      const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';
      const V = (x, y, z) => new THREE.Vector3(x, y, z);
      this.material = new THREE.ShaderMaterial({
        uniforms: {
          tDepth: { value: null }, tNoise: { value: this.noise }, tFlow: { value: this.flow },
          projInv: { value: new THREE.Matrix4() }, camWorld: { value: new THREE.Matrix4() }, camPos: { value: new THREE.Vector3() },
          time: { value: 0 }, strength: { value: 1 }, steps: { value: quality.fogSteps || 32 },
          keyPos: { value: V(0, 0, 2) }, keyDir: { value: V(0, 0, -1) }, core: { value: V(0.5, 0.2, 0) },
          keyCol: { value: new THREE.Color(1.95, 1.88, 1.78) }, rimCol: { value: new THREE.Color(0.20, 0.24, 0.32) }, ambCol: { value: new THREE.Color(0.075, 0.085, 0.11) },
          rimDir: { value: V(0.7, 0.5, 0.5).normalize() },
          swA: { value: V(0, 0, 0) }, swB: { value: V(1, 0, 0) },
          glintPos: { value: V(0, 0, 9) }, glintI: { value: 0 },
          wind: { value: new THREE.Vector2(0.15, 0.05) }, stir: { value: new THREE.Vector2(0, 0) }, agit: { value: 0 },
          tFluid: { value: null }, fluidBox: { value: V(0.1, 0, 5.6) },
          sigM: { value: 5.2 }, haze: { value: 0.035 },
        },
        vertexShader: vs, fragmentShader: FOG_FRAG, depthTest: false, depthWrite: false,
      });
      this.comp = new THREE.ShaderMaterial({
        uniforms: { tDiffuse: { value: null }, tFog: { value: this.fogRT.texture }, fogTexel: { value: new THREE.Vector2(1 / Math.round(pw * FOG_SCALE), 1 / Math.round(ph * FOG_SCALE)) } },
        vertexShader: vs, fragmentShader: FOGCOMP_FRAG, depthTest: false, depthWrite: false,
      });
      this.quad = new THREE.FullScreenQuad(this.material);
      this.quad2 = new THREE.FullScreenQuad(this.comp);
    }
    setSize(w, h) { const fw = Math.max(2, Math.round(w * FOG_SCALE)), fh = Math.max(2, Math.round(h * FOG_SCALE)); this.fogRT.setSize(fw, fh); this.comp.uniforms.fogTexel.value.set(1 / fw, 1 / fh); }
    render(renderer, writeBuffer, readBuffer) {
      const u = this.material.uniforms;
      u.tDepth.value = shared.depth;
      u.projInv.value.copy(camera.projectionMatrixInverse); u.camWorld.value.copy(camera.matrixWorld);
      u.camPos.value.setFromMatrixPosition(camera.matrixWorld);
      renderer.setRenderTarget(this.fogRT);
      this.quad.render(renderer);
      this.comp.uniforms.tDiffuse.value = readBuffer.texture;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      this.quad2.render(renderer);
    }
    dispose() { this.material.dispose(); this.comp.dispose(); this.quad.dispose(); this.quad2.dispose(); this.noise.dispose(); this.flow.dispose(); this.fogRT.dispose(); }
  }

  // ---- motion blur on the sword (the only thing that moves fast): its own velocity buffer, so the mist and floor stay sharp
  class MotionBlurPass extends THREE.Pass {
    constructor(roots) {
      super();
      this.needsSwap = true; this.enabled = false; this.off = false;
      const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';
      const rtOpt = (f) => ({ type: THREE.HalfFloatType, minFilter: f, magFilter: f, depthBuffer: false });
      this.hw = Math.max(2, Math.round(pw / 2)); this.hh = Math.max(2, Math.round(ph / 2));
      this.qw = Math.max(2, Math.round(pw / 4)); this.qh = Math.max(2, Math.round(ph / 4));
      this.velRT = new THREE.WebGLRenderTarget(this.hw, this.hh, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
      this.dA = new THREE.WebGLRenderTarget(this.qw, this.qh, rtOpt(THREE.NearestFilter));
      this.dB = new THREE.WebGLRenderTarget(this.qw, this.qh, rtOpt(THREE.NearestFilter));
      this.dC = new THREE.WebGLRenderTarget(this.qw, this.qh, rtOpt(THREE.LinearFilter));
      const sm = (fs, u) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: vs, fragmentShader: fs, depthTest: false, depthWrite: false });
      this.mDown = sm(MB_DOWN_FS, { tVel: { value: null }, texel: { value: new THREE.Vector2(1 / this.hw, 1 / this.hh) } });
      this.mDil = sm(MB_DILATE_FS, { tVel: { value: null }, stepUv: { value: new THREE.Vector2(1 / this.qw, 0) } });
      this.mBlur = sm(MB_BLUR_FS, { tDiffuse: { value: null }, tVel: { value: null }, resolution: { value: new THREE.Vector2(pw, ph) }, shutter: { value: 0.75 }, maxPx: { value: 44 } });
      this.qDown = new THREE.FullScreenQuad(this.mDown); this.qDil = new THREE.FullScreenQuad(this.mDil); this.qBlur = new THREE.FullScreenQuad(this.mBlur);
      this.velScene = new THREE.Scene(); this.velScene.matrixWorldAutoUpdate = false; this.velScene.background = null;
      this.items = [];
      roots.forEach((r) => r.traverse((o) => {
        if (!o.isMesh || !o.geometry) return;
        const m = new THREE.ShaderMaterial({ uniforms: { prevMVP: { value: new THREE.Matrix4() } }, vertexShader: VEL_VS, fragmentShader: VEL_FS, side: o.material && o.material.side !== undefined ? o.material.side : THREE.FrontSide });
        const vm = new THREE.Mesh(o.geometry, m); vm.matrixAutoUpdate = false; vm.frustumCulled = false; this.velScene.add(vm);
        this.items.push({ src: o, vm, prev: new THREE.Matrix4(), has: false });
      }));
      this.prevVP = new THREE.Matrix4(); this.curVP = new THREE.Matrix4(); this.hasPrev = false;
      this._c = new THREE.Color();
    }
    setSize(w, h) {
      this.hw = Math.max(2, Math.round(w / 2)); this.hh = Math.max(2, Math.round(h / 2)); this.qw = Math.max(2, Math.round(w / 4)); this.qh = Math.max(2, Math.round(h / 4));
      this.velRT.setSize(this.hw, this.hh); this.dA.setSize(this.qw, this.qh); this.dB.setSize(this.qw, this.qh); this.dC.setSize(this.qw, this.qh);
      this.mDown.uniforms.texel.value.set(1 / this.hw, 1 / this.hh);
      this.mBlur.uniforms.resolution.value.set(w, h);
      this.hasPrev = false;
    }
    // once per frame, after the poses and the camera are final: velocities = this frame vs the last one
    prepare(reset) {
      this.curVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      let moved = 0;
      for (const it of this.items) {
        const cur = it.src.matrixWorld;
        it.vm.matrixWorld.copy(cur); it.vm.visible = it.src.visible;
        if (!it.has || reset || !this.hasPrev) { it.prev.copy(cur); it.has = true; }
        else { const a = cur.elements, b = it.prev.elements; for (let k = 0; k < 16; k++) moved = Math.max(moved, Math.abs(a[k] - b[k])); }
        it.vm.material.uniforms.prevMVP.value.multiplyMatrices((this.hasPrev && !reset) ? this.prevVP : this.curVP, it.prev);
      }
      this.moved = moved;
      this.enabled = !this.off && moved > 0.0012;
      for (const it of this.items) it.prev.copy(it.src.matrixWorld);
      this.prevVP.copy(this.curVP); this.hasPrev = true;
    }
    render(renderer, writeBuffer, readBuffer) {
      const oc = renderer.getClearColor(this._c).getHex(), oa = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(this.velRT); renderer.clear(true, true, false);
      renderer.render(this.velScene, camera);
      renderer.setClearColor(oc, oa);
      this.mDown.uniforms.tVel.value = this.velRT.texture; renderer.setRenderTarget(this.dA); this.qDown.render(renderer);
      this.mDil.uniforms.tVel.value = this.dA.texture; this.mDil.uniforms.stepUv.value.set(1 / this.qw, 0); renderer.setRenderTarget(this.dB); this.qDil.render(renderer);
      this.mDil.uniforms.tVel.value = this.dB.texture; this.mDil.uniforms.stepUv.value.set(0, 1 / this.qh); renderer.setRenderTarget(this.dC); this.qDil.render(renderer);
      this.mBlur.uniforms.tDiffuse.value = readBuffer.texture; this.mBlur.uniforms.tVel.value = this.dC.texture;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      this.qBlur.render(renderer);
    }
    dispose() { [this.velRT, this.dA, this.dB, this.dC].forEach((r) => r.dispose()); [this.mDown, this.mDil, this.mBlur].forEach((m) => m.dispose()); }
  }
  const mb = new MotionBlurPass(mbRoots || []);
  composer.addPass(mb);

  const fog = new FogPass();
  const fluid = makeFloorFluid(THREE); fog.material.uniforms.tFluid.value = fluid.tex; fog.material.uniforms.fluidBox.value.set(...fluid.box);
  composer.addPass(fog);

  class DofPass extends THREE.Pass {
    constructor() {
      super();
      this.material = new THREE.ShaderMaterial({
        uniforms: {
          tDiffuse: { value: null }, tDepth: { value: null }, resolution: { value: new THREE.Vector2(pw, ph) },
          focusZ: { value: 1 }, cocScale: { value: 14 }, maxCoc: { value: 12 }, cameraNear: { value: camera.near }, cameraFar: { value: camera.far },
        },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: DOF_FRAG, depthTest: false, depthWrite: false,
      });
      this.quad = new THREE.FullScreenQuad(this.material);
    }
    setSize(w, h) { this.material.uniforms.resolution.value.set(w, h); }
    render(renderer, writeBuffer, readBuffer) {
      const u = this.material.uniforms;
      u.tDiffuse.value = readBuffer.texture; u.tDepth.value = shared.depth;
      u.cameraNear.value = camera.near; u.cameraFar.value = camera.far;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      this.quad.render(renderer);
    }
    dispose() { this.material.dispose(); this.quad.dispose(); }
  }
  const dof = new DofPass();
  composer.addPass(dof);


  class StreakPass extends THREE.Pass {
    constructor() {
      super();
      this.needsSwap = true; this.enabled = false; this.strength = 0;
      const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';
      this.NL = 6;
      this.dims(pw, ph);
      const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
      this.rB = new THREE.WebGLRenderTarget(this.sz[0][0], this.sz[0][1], o);
      this.rL = this.sz.map((s) => new THREE.WebGLRenderTarget(s[0], s[1], o));
      const sm = (fs, u) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: vs, fragmentShader: fs, depthTest: false, depthWrite: false });
      this.mBright = sm(STK_BRIGHT_FS, { tDiffuse: { value: null }, thr: { value: 1.6 }, px: { value: new THREE.Vector2(1 / pw, 1 / ph) } });
      this.mV = sm(STK_V_FS, { tSrc: { value: null }, stepUv: { value: new THREE.Vector2(0, 1 / this.sz[0][1]) } });
      this.mDown = sm(STK_DOWN_FS, { tSrc: { value: null }, sx: { value: 1 / this.sz[0][0] } });
      const cu = { tDiffuse: { value: null }, strength: { value: 0 }, tintA: { value: new THREE.Vector3(0.62, 0.80, 1.0) }, tintB: { value: new THREE.Vector3(0.10, 0.34, 1.0) } };
      for (let k = 0; k < 6; k++) cu['t' + k] = { value: null };
      this.mComp = sm(STK_COMP_FS, cu);
      this.q1 = new THREE.FullScreenQuad(this.mBright); this.qv = new THREE.FullScreenQuad(this.mV); this.q2 = new THREE.FullScreenQuad(this.mDown); this.q3 = new THREE.FullScreenQuad(this.mComp);
    }
    dims(w, h) {                                           // quarter width, half height; each level halves the width only: the streaks stay thin
      const w0 = Math.max(8, Math.round(w / 4)), h0 = Math.max(2, Math.round(h / 2));
      this.sz = []; for (let k = 0; k < this.NL; k++) this.sz.push([Math.max(2, Math.round(w0 / Math.pow(2, k))), h0]);
      this.px = [w, h];
    }
    setSize(w, h) {
      this.dims(w, h);
      this.rB.setSize(this.sz[0][0], this.sz[0][1]); this.rL.forEach((r, k) => r.setSize(this.sz[k][0], this.sz[k][1]));
      this.mBright.uniforms.px.value.set(1 / w, 1 / h); this.mV.uniforms.stepUv.value.set(0, 1 / this.sz[0][1]);
    }
    render(renderer, writeBuffer, readBuffer) {
      this.mBright.uniforms.tDiffuse.value = readBuffer.texture; renderer.setRenderTarget(this.rB); this.q1.render(renderer);
      this.mV.uniforms.tSrc.value = this.rB.texture; renderer.setRenderTarget(this.rL[0]); this.qv.render(renderer);
      for (let k = 1; k < this.NL; k++) {                  // 6 horizontal scales: 4 px ... 128 px per texel
        this.mDown.uniforms.tSrc.value = this.rL[k - 1].texture; this.mDown.uniforms.sx.value = 1 / this.sz[k - 1][0];
        renderer.setRenderTarget(this.rL[k]); this.q2.render(renderer);
      }
      const cu = this.mComp.uniforms; cu.tDiffuse.value = readBuffer.texture; cu.strength.value = this.strength;
      for (let k = 0; k < this.NL; k++) cu['t' + k].value = this.rL[k].texture;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.q3.render(renderer);
    }
    dispose() { this.rB.dispose(); this.rL.forEach((r) => r.dispose()); [this.mBright, this.mV, this.mDown, this.mComp].forEach((m) => m.dispose()); }
  }
  const streak = new StreakPass();
  composer.addPass(streak);

  const bloom = new THREE.UnrealBloomPass(new THREE.Vector2(pw, ph), quality.bloom, 0.5, 1.15);
  composer.addPass(bloom);

  const fin = new THREE.ShaderPass(new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, resolution: { value: new THREE.Vector2(pw, ph) }, time: { value: 0 }, vignette: { value: 0.96 }, grain: { value: 0.040 }, ca: { value: 0.0007 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: FIN_FRAG,
  }));
  composer.addPass(fin);
  composer.addPass(new THREE.OutputPass());
  const sharp = new THREE.ShaderPass(new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, resolution: { value: new THREE.Vector2(pw, ph) }, amount: { value: quality.sharpen != null ? quality.sharpen : 0.55 }, contrast: { value: 0.22 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: SHARP_FRAG, depthTest: false, depthWrite: false,
  }));
  composer.addPass(sharp);

  return {
    composer, dof, bloom, fin, sharp, fog, fluid, mb, streak,
    resize(w, h, dpr) {
      const pw2 = Math.max(2, Math.round(w * dpr)), ph2 = Math.max(2, Math.round(h * dpr));
      composer.setSize(pw2, ph2);
      dof.setSize(pw2, ph2); fin.uniforms.resolution.value.set(pw2, ph2); sharp.uniforms.resolution.value.set(pw2, ph2);
    },
  };
}
