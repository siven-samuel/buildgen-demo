// view_mat.js - materials of the web page (docs/web.md): GLSL port of M_ZnBox (boards, beams: instance space box projection, hex tiling, worn edges),
// M_BG_WinRoom2 (rooms behind glass) and the edge plants / dust. M_ZnSol is baked to PBR maps by pack_models.py. three.js r147.
// Frame: UE (cm, Z up) -> three (m): x = X, y = Z, z = Y, so ".xzy" turns one into the other.
window.BgMat = (U, tex, styleOf) => {
const V3 = THREE.Vector3;
const AO_P = 'uniform sampler2D aoT; uniform vec2 res; uniform float aoOn;\n';
const AO_F = 'float aoS = mix(1.0, texture2D(aoT, gl_FragCoord.xy / res).r, aoOn); reflectedLight.indirectDiffuse *= aoS; reflectedLight.indirectSpecular *= aoS;\n';
const ao = (key, m, f) => {
  m.onBeforeCompile = sh => { Object.assign(sh.uniforms, { aoT: U.aoT, res: U.res, aoOn: U.aoOn }); sh.fragmentShader = AO_P + sh.fragmentShader.replace('#include <aomap_fragment>', AO_F); if (f) f(sh); };
  m.customProgramCacheKey = () => key; return m;
};
const rep = (s, a, b) => { if (!s.includes(a)) throw Error('shader chunk ' + a); return s.replace(a, () => b); };
// znwear.hlsl: wear level of the building (plWear 3-4); p = metres, z = height above ground
const ZW_V = 'varying vec3 zwP;\n', ZW_VM = '#include <begin_vertex>\n'+'zwP = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xzy;';
const ZW_F = `varying vec3 zwP; uniform float wear; float zwR;
float zH(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float zN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec4 a = vec4(zH(i), zH(i + vec3(1, 0, 0)), zH(i + vec3(0, 1, 0)), zH(i + vec3(1, 1, 0))), b = vec4(zH(i + vec3(0, 0, 1)), zH(i + vec3(1, 0, 1)), zH(i + vec3(0, 1, 1)), zH(i + vec3(1, 1, 1))), c = mix(a, b, f.z);
  return mix(mix(c.x, c.y, f.x), mix(c.z, c.w, f.x), f.y); }
vec3 znWear(vec3 C, float nz) {
  float e = clamp((wear - 0.5) / 1.1, 0.0, 1.0); zwR = 0.0; if (e < 0.001) return C;
  vec3 p = zwP; float side = 1.0 - smoothstep(0.45, 0.8, abs(nz)), big = zN(p * 0.8 + 3.1) * 0.5 + zN(p * 2.4 + 7.7) * 0.32 + zN(p * 8.7) * 0.18, fine = zN(p * 23.0 + 1.3) * 0.6 + zN(p * 61.0) * 0.4;
  float grime = smoothstep(0.66 - 0.24 * e, 0.9 - 0.24 * e, big + (fine - 0.5) * 0.12), st = zN(vec3(p.xy * 6.1, p.z * 0.33)) * 0.6 + zN(vec3(p.xy * 18.0, p.z * 0.9)) * 0.4; st = smoothstep(0.68 - 0.2 * e, 0.92 - 0.22 * e, st) * side;
  float gr = (1.0 - smoothstep(0.0, 0.5 + 0.9 * e, p.z + (big - 0.5) * 1.6)) * side, spot = smoothstep(0.74 - 0.1 * e, 0.8 - 0.1 * e, fine) * smoothstep(0.4, 0.62, big), L = dot(C, vec3(0.3, 0.59, 0.11));
  vec3 c = mix(C, L * vec3(1.04, 0.99, 0.9), 0.38 * e); c *= 1.0 - grime * e * vec3(0.42, 0.47, 0.54); c *= 1.0 - st * e * vec3(0.5, 0.53, 0.57); c *= 1.0 - gr * e * vec3(0.48, 0.5, 0.58); c = mix(c, L * vec3(0.5, 0.47, 0.4), spot * 0.6 * e);
  float moss = smoothstep(0.62, 0.8, zN(p * 1.7 + 19.0) * 0.6 + fine * 0.4) * clamp(gr + (1.0 - side) * 0.7, 0.0, 1.0) * clamp(e * 1.6 - 0.6, 0.0, 1.0); c = mix(c, vec3(0.085, 0.1, 0.035) * (0.6 + 0.8 * fine), moss * 0.6);
  zwR = clamp(e * (0.35 + 0.5 * grime + 0.4 * gr), 0.0, 1.0); return c;
}
`;
const ZW_C = '#include <color_fragment>\n'+'diffuseColor.rgb = znWear(diffuseColor.rgb, inverseTransformDirection(normalize(vNormal), viewMatrix).y);', ZW_R = 'roughnessFactor = mix(roughnessFactor, 0.95, zwR);';
const part = async (n, slot) => {
  const st = styleOf(n), t = (st.slot && st.slot[n] && st.slot[n][slot]) || st.tex[n] || n, mk = (st.mask || []).includes(t), [a, b, c] = await Promise.all([tex(t + '_A', 1, st), tex(t + '_N', 0, st), tex(t + '_R', 0, st)]);
  const m = new THREE.MeshStandardMaterial({ map: a, normalMap: b, roughnessMap: c, metalnessMap: c, metalness: 1, roughness: 1 });
  if (mk) { m.alphaTest = 0.38; m.side = THREE.DoubleSide; m.userData.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: a, alphaTest: 0.38, side: THREE.DoubleSide }); }   // leaves (manifest "masked")
  // tree crowns (22. 12. 2026): the normals of the file point out of the crown on both sides of a leaf (no flip), no wall grime, some light through the leaves
  if (mk && /^BgStrom/.test(n)) return ao('leaf', m, sh => { sh.fragmentShader = rep(rep(sh.fragmentShader, '#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); geometryNormal = normal;'),
    '#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= 0.35; reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.42, 0.46, 0.2) * LEAF_T;').replace('void main() {', '#define LEAF_T 0.6\nvoid main() {'); });
  return ao(mk ? 'partM' : 'part', m, sh => {
    sh.uniforms.wear = U.wear; sh.vertexShader = ZW_V + rep(sh.vertexShader, '#include <begin_vertex>', ZW_VM);
    sh.fragmentShader = ZW_F + rep(rep(sh.fragmentShader, '#include <color_fragment>', ZW_C), '#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + ZW_R);
  });
};

// ---------------------------------------------------------------- pieces of the zone engine: GLSL port of M_ZnBox (_zona/ue_zona_mat.py GEO, EDGE, TEX_CODE, FX, CR, N, C)
// RowMode 1 roof tiles / slates, 2 bricks / shingles (component coordinates), 3 boards, -1 plaster across pieces with brick under it, 0 hex tiling;
// Shape 1-3 cut plaster pieces, 4-7 round clay pieces (geometry: shapeGeo). Parameters per material come from pack_models.py (style.json "box" -> p).
// UE "mul(v, R)" = GLSL "R * v" and "mul(R, v)" = "v * R" (row / column major). Component axes = world here (LX, LY, LZ = identity).
const ZP = ['Tiling', 'NoSwap', 'RowMode', 'FlipV', 'EdgeW', 'WearAmt', 'ChipAmt', 'DripAmt', 'DripLen', 'RowN', 'TileN', 'RowPhase', 'Shape', 'Inset', 'DripP', 'DripD', 'CrackAmt',
  'Stag', 'Arc', 'RotS', 'TintV', 'Macro', 'Reveal', 'Hrb', 'Prask', 'RevX', 'RevY', 'RevS', 'Zatek'];
const ZD = { Tiling: 1, EdgeW: 0.02, DripLen: 0.3, RowN: 3, TileN: 5, RowPhase: 0.335, DripP: 0.6, DripD: 22, RevX: 4, RevY: 18, RevS: 1, Zatek: 1 };
const BOX_V = 'flat varying vec3 bS; flat varying vec3 bO; flat varying vec3 bX; flat varying vec3 bY; flat varying vec3 bZ; varying vec3 bN; varying vec3 bP;\n';
const BOX_VM = `#include <begin_vertex>
mat4 bM = modelMatrix * instanceMatrix; vec3 bax = bM[0].xzy, baz = bM[1].xzy, bay = bM[2].xzy;
bS = vec3(length(bax), length(bay), length(baz)); bX = bax / bS.x; bY = bay / bS.y; bZ = baz / bS.z; bO = bM[3].xzy; bN = normal.xzy; bP = position.xzy * bS; zwP = (bM * vec4(position, 1.0)).xzy;
`;
const BOX_F = BOX_V + 'uniform float zp[' + ZP.length + '];\n' + ZP.map((n, i) => `#define z${n} zp[${i}]`).join('\n') + `
uniform vec3 farba; uniform vec3 wTint; uniform vec3 krem; uniform sampler2D tA; uniform sampler2D tN; uniform sampler2D tR; uniform sampler2D t2A; uniform sampler2D t2N; uniform sampler2D t2R;
vec2 zH2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float zH3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float zvn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec4 a = vec4(zH3(i), zH3(i + vec3(1, 0, 0)), zH3(i + vec3(0, 1, 0)), zH3(i + vec3(1, 1, 0))), b = vec4(zH3(i + vec3(0, 0, 1)), zH3(i + vec3(1, 0, 1)), zH3(i + vec3(0, 1, 1)), zH3(i + vec3(1, 1, 1))), c = mix(a, b, f.z);
  return mix(mix(c.x, c.y, f.x), mix(c.z, c.w, f.x), f.y); }
float zvn2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(zH2(i).x, zH2(i + vec2(1, 0)).x, f.x), mix(zH2(i + vec2(0, 1)).x, zH2(i + vec2(1, 1)).x, f.x), f.y); }
mat2 zRot(vec2 id, float s) { float a = abs(id.x * id.y) + abs(id.x + id.y) + 3.14159265; a = mod(a, 6.2831853); if (a > 3.14159265) a -= 6.2831853; a *= s; float c = cos(a), si = sin(a); return mat2(c, -si, si, c); }
float zve(vec2 p) { vec2 n = floor(p), f = fract(p), mg = vec2(0.0), mr = vec2(0.0); float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(i, j), r = g + zH2(n + g) - f; float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; } }
  md = 8.0; for (int k = -2; k <= 2; k++) for (int l = -2; l <= 2; l++) { vec2 g = mg + vec2(l, k), r = g + zH2(n + g) - f; if (dot(mr - r, mr - r) > 0.00001) md = min(md, dot(0.5 * (mr + r), normalize(r - mr))); }
  return md; }
vec3 gAlb, gNrm; float gRo;
void boxSurf(vec3 tint) {
  float kA = wear * 2.0, kE = wear < 0.5 ? 1.0 : 1.0 + (wear - 0.5) * 0.7, kR = wear < 0.5 ? wear * 2.0 : 1.0 + (wear - 0.5) * 0.75;
  float WearAmt = zWearAmt * kA, ChipAmt = zChipAmt * kA, DripAmt = zDripAmt * kA, CrackAmt = zCrackAmt * kA, EdgeW = zEdgeW * kE, DripLen = zDripLen * kE, Reveal = zReveal * kR, Shape = zShape;
  vec3 Farba = farba * tint;
  // ---- GEO
  vec3 s = bS, p = bP, NL = bN, a = abs(NL), AX = bX * s.x, AY = bY * s.y, AZ = bZ * s.z; vec2 q, ext; vec3 T, B, N;
  vec3 cpo = vec3(0.0), cvT = vec3(0.0), cvB = vec3(0.0); vec2 cvq = vec2(0.0); float crv = Shape > 3.5 ? 1.0 : 0.0;
  if (a.x >= a.y && a.x >= a.z) { q = p.yz; ext = s.yz; T = AY; B = AZ; N = AX * sign(NL.x); }
  else if (a.y >= a.z) { q = p.xz; ext = s.xz; T = AX; B = AZ; N = AY * sign(NL.y); }
  else { q = p.xy; ext = s.xy; T = AX; B = AY; N = AZ * sign(NL.z); }
  float shp = (Shape > 0.5 && a.y >= a.x && a.y >= a.z) ? Shape : 0.0;
  if (zNoSwap < 0.5 && shp < 0.5 && ext.y > ext.x) { q = vec2(q.y, -q.x); ext = ext.yx; vec3 t0 = T; T = B; B = -t0; }
  T = normalize(T); B = normalize(B); N = normalize(N);
#ifdef Z_CRV
  { vec3 X = bX, Y = bY, Z = bZ; N = normalize(NL.x * AX + NL.y * AY + NL.z * AZ);
    if (Shape > 4.5 && Shape < 5.5) {
      float an = atan(max(p.z / s.z + 0.5, 0.0), -2.0 * p.y / s.y), arc = an * (s.y * 0.25 + s.z * 0.5);
      T = X; q = vec2(p.x, arc); ext = vec2(s.x, 4.0); cvq = vec2(p.x, arc - s.z * 0.5); cvT = X; cvB = Z; cpo = X * p.x + Y * p.y * 0.3 + Z * p.z;
    } else if (Shape > 6.5) {
      vec2 d = p.xy / max(s.xy * 0.5, 0.001); float r = length(d); vec2 dn = r > 0.0001 ? d / r : vec2(1, 0);
      float K = s.y * 0.25 + s.z * 0.5, rr = (1.5707963 - atan(max(p.z / s.z + 0.5, 0.0), max(r, 0.0001))) * K;
      T = normalize(X - N * dot(X, N) + Y * 0.0001); q = dn * rr; ext = vec2(4.0); cvq = vec2(dn.x * rr, dn.y * rr + 1.5707963 * K - s.z * 0.5); cvT = X; cvB = Z; cpo = X * p.x + Y * p.y * 0.3 + Z * p.z;
    } else {
      vec2 d = p.xy + s.xy * 0.5; float th = atan(d.y, d.x), R = s.x, v = p.z;
      if (Shape > 5.5) v = atan(max(p.z / s.z + 0.5, 0.0), 2.0 * length(d) / R - 1.0) * (s.y * 0.25 + s.z * 0.5) - s.z * 0.5;
      T = normalize(Y * cos(th) - X * sin(th)); q = vec2(th * R, v); ext = vec2(4.0); cvq = vec2(th * R - s.y * 0.5, v); cvT = Y; cvB = Z;
      cpo = X * (cos(th) * R * 0.5 - s.x * 0.5) + Y * (sin(th) * R * 0.5 - s.y * 0.5) + Z * p.z;
    }
    B = normalize(cross(N, T)); }
#endif
  vec3 o = bO; float h1 = fract(sin(dot(floor(o * 20.0 + 0.5), vec3(12.9898, 78.233, 37.719))) * 43758.5453), h2 = fract(h1 * 91.173 + 0.317);
  // ---- EDGE
  vec2 hd = ext * 0.5 - abs(q); float de = min(hd.x, hd.y), top = 1000.0, hor = 0.0;
  if (abs(B.z) > abs(T.z)) { top = ext.y * 0.5 - q.y * sign(B.z); hor = q.x; } else { top = ext.x * 0.5 - q.x * sign(T.z); hor = q.y; }
  if (shp > 0.5) {
    float L = ext.x, H = ext.y, zs, w0 = L, Inset = zInset;
    if (shp < 1.5) zs = -H * 0.5 + H * (0.5 - q.x / L); else if (shp < 2.5) { w0 = L * 0.5; zs = -H * 0.5 + H * (L * 0.5 - q.x) / w0; } else { w0 = L * 0.5; zs = -H * 0.5 + H * (1.0 - 2.0 * abs(q.x) / L); }
    float cs = w0 / sqrt(w0 * w0 + H * H); de = (zs - q.y) * cs - Inset; de = min(de, q.y + H * 0.5 - (shp < 1.5 ? Inset : 0.0));
    if (shp < 2.5) de = min(de, q.x + L * 0.5 - Inset);
    if (B.z > 0.0) top = zs - q.y - Inset / cs; else top = q.y + H * 0.5;
    if (shp > 1.5 && shp < 2.5) { de = min(de, H * 0.5 - q.y - Inset); if (B.z > 0.0) top = min(top, H * 0.5 - q.y - Inset); }
    hor = q.x; de = max(de, 0.0); top = max(top, 0.0);
  }
  if (crv > 0.5) { de = 1000.0; top = 1000.0; }
  // ---- TEX
  vec3 ow = o, alb; vec2 nr; float ro;
#if Z_RM > 0
  { float dn = (B.z > 0.0 ? -1.0 : 1.0) * (zFlipV > 0.5 ? -1.0 : 1.0);
#if Z_RM == 1
    vec2 P = vec2(q.x * zTiling * zTileN + h2 * 37.0, 0.9999 - (ext.y * 0.5 - dn * q.y) * zTiling * zRowN); float row = 0.0, seed = floor(h1 * 971.0);
#else
    vec2 P = vec2((q.x + dot(ow, T)) * zTiling * zTileN, dn * (q.y + dot(ow, B)) * zTiling * zRowN); float row = floor(P.y), seed = 0.0;
#endif
    vec2 gx = dFdx(P), gy = dFdy(P); float fp = max(length(gx), length(gy)), ly = P.y - row, tn = 0.5; vec2 cn = vec2(zTileN, zRowN);
#if Z_RM == 3
    float x = P.x / 1.7 + zH2(vec2(row, 3.0)).x * 31.0, i = floor(x), f = x - i, w = smoothstep(0.8, 1.0, f); vec2 r1 = zH2(vec2(i, row)), r2 = zH2(vec2(i + 1.0, row));
    vec2 u1 = vec2(P.x + r1.y * 7.0, (floor(r1.x * zRowN) + ly) / zRowN + zRowPhase), u2 = vec2(P.x + r2.y * 7.0, (floor(r2.x * zRowN) + ly) / zRowN + zRowPhase); gx /= cn; gy /= cn;
    alb = mix(textureGrad(tA, u1, gx, gy).rgb, textureGrad(tA, u2, gx, gy).rgb, w); nr = mix(textureGrad(tN, u1, gx, gy).xy, textureGrad(tN, u2, gx, gy).xy, w) * 2.0 - 1.0;
    ro = mix(textureGrad(tR, u1, gx, gy).g, textureGrad(tR, u2, gx, gy).g, w); tn = zH2(vec2(row, 11.0)).x; nr.y *= dn;
#else
    bool roof = ${'Z_RM'} == 1; float lx = P.x - (roof ? 0.0 : fract(row * zStag)), c = floor(lx); lx -= c;
    if (zArc > 0.5 && !roof) { float ch = zTileN / zRowN; vec2 d = vec2(lx - 0.5, ly * ch - (ch - 0.5)); if (d.y > 0.0 && dot(d, d) > 0.25) { row += 1.0; ly -= 1.0; lx = P.x - fract(row * zStag); c = floor(lx); lx -= c; } }
    vec2 r1 = zH2(vec2(c + seed * 3.0, row * 1.7 + seed)), r2 = zH2(vec2(c * 1.3 + 5.0, row + seed * 2.0 + 17.0)); float hv = floor(zTileN * zRowN * 0.5);
    float id = min(floor(r1.x * hv), hv - 1.0) * 2.0 + fract(abs(c) * 0.5) * 2.0, cr = floor((id + 0.5) / zTileN), ci = id - cr * zTileN, mi = r2.x > 0.5 ? -1.0 : 1.0;
    vec2 uv = vec2((ci + (mi < 0.0 ? 1.0 - lx : lx) + fract(cr * zStag)) / zTileN, (cr + ly) / zRowN + zRowPhase); gx = gx * vec2(mi, 1.0) / cn; gy = gy * vec2(mi, 1.0) / cn;
    alb = textureGrad(tA, uv, gx, gy).rgb; nr = (textureGrad(tN, uv, gx, gy).xy * 2.0 - 1.0) * vec2(mi, dn); ro = textureGrad(tR, uv, gx, gy).g; tn = r2.y;
#endif
    alb *= 1.0 + (tn - 0.5) * 2.0 * zTintV * clamp(1.6 - fp, 0.0, 1.0); }
#else
  { bool spoj = ${'Z_RM'} < 0;
    vec2 st = spoj ? vec2(q.x + dot(ow, T), (B.z > 0.0 ? -1.0 : 1.0) * (q.y + dot(ow, B))) * zTiling : q * zTiling + vec2(h1 * 13.7, h2 * 5.3);
    if (spoj && crv > 0.5) st = vec2(cvq.x + dot(ow, cvT), -(cvq.y + dot(ow, cvB))) * zTiling;
    vec2 gx = dFdx(st), gy = dFdy(st);
    if (!spoj && max(ext.x, ext.y) * zTiling < 1.3) { alb = textureGrad(tA, st, gx, gy).rgb; nr = textureGrad(tN, st, gx, gy).xy * 2.0 - 1.0; ro = textureGrad(tR, st, gx, gy).g; }
    else {
      vec2 sk = vec2(st.x - 0.57735027 * st.y, 1.15470054 * st.y) * 3.4641016, b = floor(sk); vec3 tp = vec3(fract(sk), 0.0); tp.z = 1.0 - tp.x - tp.y;
      float sa = step(0.0, -tp.z), sb = 2.0 * sa - 1.0; vec3 w = vec3(-tp.z * sb, sa - tp.y * sb, sa - tp.x * sb); vec2 v[3]; v[0] = b + vec2(sa, sa); v[1] = b + vec2(sa, 1.0 - sa); v[2] = b + vec2(1.0 - sa, sa);
      vec4 ac = vec4(0.0); vec2 nn = vec2(0.0); float rr = 0.0;
      for (int k = 0; k < 3; k++) {
        mat2 R = zRot(v[k], zRotS); vec2 cc = vec2(v[k].x + 0.5 * v[k].y, 0.8660254 * v[k].y) / 3.4641016, t = R * (st - cc) + cc + zH2(v[k]), g1 = R * gx, g2 = R * gy;
        vec3 d = textureGrad(tA, t, g1, g2).rgb; float W = (0.4 + 0.6 * dot(d, vec3(0.299, 0.587, 0.114))) * pow(max(w[k], 0.0001), 7.0);
        ac += vec4(d, 1.0) * W; nn += ((textureGrad(tN, t, g1, g2).xy * 2.0 - 1.0) * R) * W; rr += textureGrad(tR, t, g1, g2).g * W;
      }
      alb = ac.rgb / ac.a; nr = nn / ac.a; ro = rr / ac.a;
    } }
#endif
#ifdef Z_MACRO
  { vec3 cp = crv > 0.5 ? ow + cpo : ow + T * q.x + B * q.y; alb *= 1.0 + zMacro * ((zvn(cp * 0.17) * 0.6 + zvn(cp * 0.49 + 7.3) * 0.4) - 0.5) * 2.6; }
#endif
  vec3 alb0 = alb; alb *= Farba;
#ifdef Z_REV
  if (Reveal > 0.001 && (abs(N.z) < 0.5 || crv > 0.5)) {
    vec3 cp = crv > 0.5 ? ow + cpo : ow + T * q.x + B * q.y; vec2 w2 = crv > 0.5 ? vec2(cvq.x + dot(ow, cvT), cvq.y + dot(ow, cvB)) : vec2(dot(cp, T), cp.z);
    vec3 c1 = cp + (vec3(zvn(cp * 5.1), zvn(cp * 5.1 + 9.0), zvn(cp * 5.1 + 21.0)) - 0.5) * 0.16;
    { float f1 = zvn(c1 * 0.85 + 5.1) * 0.55 + zvn(c1 * 2.6 + 1.7) * 0.3 + zvn(cp * 8.3) * 0.15; alb = mix(alb, alb0 * krem, smoothstep(0.52, 0.68, f1) * 0.5);
      float f2 = zvn(c1 * 1.3 + 31.0) * 0.6 + zvn(cp * 4.7 + 13.0) * 0.4; alb *= 1.0 - smoothstep(0.55, 0.8, f2) * 0.3 * vec3(0.6, 0.85, 1.0);
      float st2 = zvn(vec3(cp.x * 6.5, cp.y * 6.5, cp.z * 0.45)) * 0.65 + zvn(vec3(cp.x * 17.0, cp.y * 17.0, cp.z * 1.1)) * 0.35; alb *= 1.0 - smoothstep(0.56, 0.82, st2) * 0.3 * zZatek;
      alb *= 1.0 - 0.28 * smoothstep(0.7, 0.0, cp.z + (zvn(cp * 3.1) - 0.5) * 0.6); }
    float nz = zvn(c1 * 0.62 + 11.3) * 0.62 + zvn(c1 * 1.9 + 3.7) * 0.26 + zvn(c1 * 7.0) * 0.12; nz += (zvn(cp * 31.0) - 0.5) * 0.022;
    nz -= crv * smoothstep(0.15, 0.6, N.z) * 0.45; nz += 0.1 * smoothstep(1.6, 0.0, cp.z) - 0.02;
    float e = nz - mix(0.82, 0.4, Reveal), aa = max(fwidth(e), 0.0025), k = smoothstep(-aa, aa, e);
    vec2 P = vec2(w2.x * zRevX, -w2.y * zRevY); float row = floor(P.y); P.x -= fract(row * 0.5); vec2 r1 = zH2(vec2(floor(P.x), row));
    vec2 uvb = vec2(P.x + fract(row * 0.5), P.y) / vec2(zRevX, zRevY) / zRevS, g1 = dFdx(vec2(w2.x, -w2.y)) / zRevS, g2 = dFdy(vec2(w2.x, -w2.y)) / zRevS;
    vec3 ba = textureGrad(t2A, uvb, g1, g2).rgb * (0.8 + 0.3 * r1.y) * vec3(0.98, 0.84, 0.7); vec2 bn = textureGrad(t2N, uvb, g1, g2).xy * 2.0 - 1.0; float br = textureGrad(t2R, uvb, g1, g2).g;
    float lip = exp(-abs(e) * 95.0), sh = clamp(1.0 - e * 26.0, 0.0, 1.0); ba *= 1.0 - 0.55 * sh; ba = mix(ba, alb * 0.8, 0.35 * clamp(1.0 - e * 9.0, 0.0, 1.0) * step(0.45, zvn(cp * 17.0)));
    float worn = clamp(1.0 + e * 14.0, 0.0, 1.0) * (1.0 - k); alb = mix(alb, dot(alb, vec3(0.3, 0.6, 0.1)) * vec3(1.02, 0.95, 0.84), 0.45 * worn); alb = mix(alb, alb * 1.25, lip * (1.0 - k) * 0.6);
    vec2 dz = vec2(zvn((c1 + T * 0.03) * 1.9 + 3.7) - zvn((c1 - T * 0.03) * 1.9 + 3.7), zvn((c1 + vec3(0, 0, 0.03)) * 1.9 + 3.7) - zvn((c1 - vec3(0, 0, 0.03)) * 1.9 + 3.7)); nr += dz * 5.0 * lip;
#ifdef Z_HRB
    { vec3 a1 = cp * 1.7 + 41.0, a2 = cp * 5.3 + 63.0, dT = T * 0.06, dB = vec3(0, 0, 0.06);
      nr -= zHrb * (vec2(zvn(a1 + dT * 1.7) - zvn(a1 - dT * 1.7), zvn(a1 + dB * 1.7) - zvn(a1 - dB * 1.7)) * 0.9 + vec2(zvn(a2 + dT) - zvn(a2 - dT), zvn(a2 + dB) - zvn(a2 - dB)) * 0.8);
      alb *= 1.0 + zHrb * (zvn(a2) - 0.5) * 0.16; }
#endif
#ifdef Z_PRASK
    { float px = max(length(dFdx(w2)), length(dFdy(w2)));
      if (px < 0.03) {
        vec2 wr = vec2(zvn(cp * 4.3 + 2.0), zvn(cp * 4.3 + 17.0)) - 0.5, w3 = vec2(zvn(cp * 19.0), zvn(cp * 19.0 + 9.0)) - 0.5;
        float m1 = smoothstep(0.34, 0.6, zvn(cp * 0.9 + 71.0)), m2 = smoothstep(0.5, 0.72, zvn(cp * 1.3 + 87.0));
        float d1 = zve(w2 * 1.15 + wr * 0.55 + w3 * 0.09) / 1.15, d2 = zve(w2 * 3.4 + wr * 1.1 + w3 * 0.25) / 3.4, l1 = 0.0009 + 0.002 * zvn(cp * 3.7 + 5.0), l2 = 0.0011;
        float cr = max((1.0 - smoothstep(l1, l1 + max(0.0015, px), d1)) * m1 * clamp(l1 * 2.5 / max(px, 0.0001), 0.0, 1.0), (1.0 - smoothstep(l2, l2 + max(0.0012, px), d2)) * m2 * 0.7 * clamp(l2 * 2.5 / max(px, 0.0001), 0.0, 1.0));
        float lip1 = (1.0 - smoothstep(0.0, 0.016, d1)) * m1; alb *= 1.0 + 0.1 * lip1 * zPrask; alb = mix(alb, alb * vec3(0.3, 0.25, 0.2), clamp(cr * zPrask, 0.0, 1.0));
      } }
#endif
    alb = mix(alb, ba, k); nr = mix(nr, bn, k); ro = mix(ro, br, k);
  }
#endif
  // ---- FX: worn edges, drips, chips
  vec2 g = q * 23.0 + h1 * 17.0, gi = floor(g), gf = fract(g); gf = gf * gf * (3.0 - 2.0 * gf);
  float n = mix(mix(fract(sin(dot(gi, vec2(127.1, 311.7))) * 43758.5453), fract(sin(dot(gi + vec2(1, 0), vec2(127.1, 311.7))) * 43758.5453), gf.x), mix(fract(sin(dot(gi + vec2(0, 1), vec2(127.1, 311.7))) * 43758.5453), fract(sin(dot(gi + vec2(1, 1), vec2(127.1, 311.7))) * 43758.5453), gf.x), gf.y);
  float edge = 1.0 - smoothstep(0.0, EdgeW * (0.4 + n), de), chip = 1.0 - smoothstep(0.0, EdgeW * (0.15 + 1.3 * n * n), de), drip = 0.0;
#ifdef Z_DRIP
  if (abs(N.z) < 0.5) {
    float hs = hor * zDripD + h1 * 7.0 + (n - 0.5) * 0.12, cc = floor(hs), fr = fract(hs), rc = fract(sin(cc * 12.9898 + h2 * 3.7) * 43758.5453), r2 = fract(rc * 57.31 + 0.13), r3 = fract(rc * 131.7 + 0.71);
    float st = 1.0 - smoothstep(0.0, 0.12 + 0.28 * r3, abs(fr - 0.35 - 0.3 * r2)), len = DripLen * (0.15 + 0.85 * r2 * r2 + 0.1 * n);
    drip = clamp((rc > 1.0 - zDripP ? 0.5 + 0.5 * r3 : 0.0) * st * (1.0 - smoothstep(0.0, len, top)) + 0.35 * (1.0 - smoothstep(0.0, 0.04, top)), 0.0, 1.0);
  }
#endif
  vec2 crk = vec2(0.0);
#ifdef Z_CRACK
  if (CrackAmt >= 0.01 && abs(N.z) <= 0.5) {
    float px = -vViewPosition.z * 0.0009;                                // pixel size in m (UE: PixelDepth * 0.0009)
    if (px <= 0.02) {
      vec2 P = q + vec2(h1 * 13.1, h2 * 7.7); float n1 = zvn2(P * 8.0), n2 = zvn2(P * 37.0), n3 = zvn2(P * 2.1 + 4.7), n4 = zvn2(P * 95.0);
      float d1 = de + (n2 - 0.5) * 0.006 + (n4 - 0.5) * 0.003, gw = 0.0015 + 0.0055 * n1 * n1, gap = 1.0 - smoothstep(gw, gw + max(0.0015, px), d1);
      float cw = 0.032 * smoothstep(0.52, 0.9, zvn2(P * 5.3 + 3.1)), dc = de + (n2 - 0.5) * 0.016 + (n4 - 0.5) * 0.006;
      float flake = cw > 0.002 ? 1.0 - smoothstep(cw, cw + max(0.0015, px), dc) : 0.0, rim = cw > 0.002 ? 1.0 - smoothstep(0.0, max(0.0022, px), abs(dc - cw)) : 0.0;
      vec2 wr = vec2(zvn2(P * 6.0), zvn2(P * 6.0 + 5.2)) - 0.5, w2 = vec2(zvn2(P * 26.0), zvn2(P * 26.0 + 9.4)) - 0.5; float dv = zve(P * 2.3 + wr * 0.75 + w2 * 0.16) / 2.3, lw = 0.0007 + 0.0014 * n1;
      float crack = (1.0 - smoothstep(lw, lw + max(0.0012, px), dv)) * clamp(lw * 3.0 / max(px, 0.0001), 0.0, 1.0);
      float mask = (1.0 - smoothstep(0.08, 0.42, de + (n1 - 0.5) * 0.2)) * smoothstep(0.42, 0.6, n3) + 0.55 * smoothstep(0.7, 0.8, n3);
      crk = vec2(clamp(max(max(gap * 0.95, rim * 0.55), crack * clamp(mask, 0.0, 1.0) * (0.5 + 0.5 * n2)), 0.0, 1.0), flake);
    }
  }
#endif
  // ---- N, C
  vec3 eo = hd.x < hd.y ? T * sign(q.x) : B * sign(q.y), nn = normalize(nr.x * T + nr.y * B + sqrt(clamp(1.0 - dot(nr, nr), 0.0, 1.0)) * N);
  float kc = shp + crv > 0.5 ? 0.0 : clamp(chip * ChipAmt, 0.0, 1.0);
  vec3 cc = mix(alb, alb * wTint, clamp(edge * WearAmt, 0.0, 1.0)); cc *= 1.0 - clamp(drip * DripAmt, 0.0, 1.0); cc *= 1.0 + clamp(chip * ChipAmt, 0.0, 1.0) * 0.12;
  cc = mix(cc, cc * vec3(0.68, 0.6, 0.51), clamp(crk.y * CrackAmt, 0.0, 1.0)); cc = mix(cc, cc * vec3(0.16, 0.14, 0.12), clamp(crk.x * CrackAmt, 0.0, 1.0));
  gAlb = cc; gRo = ro; gNrm = normalize(mix(nn, normalize(N * 0.5 + eo * 0.9 + nn * 0.2), kc)).xzy;
}
`;
const box = async n => {
  const st = styleOf(n), b = st.box[n]; if (!b) throw Error('material ' + n);
  const P = Object.assign({}, ZD, b.p || {}), T2 = b.t2 || b.t, tx = (f, s) => tex(f, s, st);
  const [a, nn, r, a2, n2, r2] = await Promise.all([tx(b.t + '_A', 1), tx(b.t + '_N'), tx(b.t + '_R'), tx(T2 + '_A', 1), tx(T2 + '_N'), tx(T2 + '_R')]);
  const rm = Math.round(P.RowMode || 0), D = { Z_RM: rm };
  if (P.Shape > 3.5) D.Z_CRV = 1; if (P.Macro > 0.001) D.Z_MACRO = 1; if (P.Reveal > 0.001 && b.t2) D.Z_REV = 1; if (P.Hrb > 0.001) D.Z_HRB = 1; if (P.Prask > 0.001) D.Z_PRASK = 1;
  if (P.CrackAmt >= 0.01) D.Z_CRACK = 1; if (P.DripAmt > 0) D.Z_DRIP = 1;
  const key = 'zbox' + Object.entries(D).map(e => e.join('')).join('_'), wt = P.WearTint || [0.7, 0.66, 0.6], kr = P.Krem || [0.96, 0.8, 0.6];
  const m = ao(key, new THREE.MeshStandardMaterial({ roughness: 1 }), sh => {
    Object.assign(sh.uniforms, { zp: { value: ZP.map(k => +P[k] || 0) }, farba: { value: new V3(...b.c) }, wTint: { value: new V3(...wt) }, krem: { value: new V3(...kr) }, wear: U.wear,
      tA: { value: a }, tN: { value: nn }, tR: { value: r }, t2A: { value: a2 }, t2N: { value: n2 }, t2R: { value: r2 } });
    sh.vertexShader = BOX_V + ZW_V + rep(sh.vertexShader, '#include <begin_vertex>', BOX_VM);
    // Z_CRACK reads vViewPosition inside BOX_F, which comes before three.js declares it: declare it first, drop the later copy
    const fs0 = D.Z_CRACK ? rep(sh.fragmentShader, 'varying vec3 vViewPosition;', '') : sh.fragmentShader;
    sh.fragmentShader = Object.entries(D).map(([k, v]) => `#define ${k} ${v}\n`).join('') + (D.Z_CRACK ? 'varying vec3 vViewPosition;\n' : '') + ZW_F + BOX_F + rep(rep(rep(rep(fs0,
      '#include <color_fragment>', 'diffuseColor.rgb = znWear(diffuseColor.rgb, inverseTransformDirection(normalize(vNormal), viewMatrix).y);'),
      '#include <map_fragment>', '#ifdef USE_COLOR\nboxSurf(vColor);\n#else\nboxSurf(vec3(1.0));\n#endif\ndiffuseColor.rgb *= gAlb;'),
      '#include <roughnessmap_fragment>', 'float roughnessFactor = gRo; ' + ZW_R), '#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gNrm, 0.0)).xyz);');
  });
  m.userData.geo = b.g || ''; return m;
};
// geometry of the shape pieces, 1 x 1 x 1 m (= ue_zona_mat.py tvar_mesh / obly_mesh in UE local cm), three frame: (x, z, y)
const GEO = {};
const shapeGeo = g => GEO[g] || (GEO[g] = (() => {
  if (!g) return new THREE.BoxGeometry(1, 1, 1);
  const P = [], N = [], put = (p, n) => { P.push(p[0] / 100, p[2] / 100, p[1] / 100); N.push(n[0], n[2], n[1]); };
  const tri = (a, b, c, na, nb, nc, out) => {                            // winding from the outward direction "out" (UE frame)
    const e = [0, 1, 2].map(i => b[i] - a[i]), f = [0, 1, 2].map(i => c[i] - a[i]), x = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    // the UE -> three frame swaps y and z (a mirror), so a triangle facing "out" in UE must be wound the other way round
    if (x[0] * out[0] + x[1] * out[1] + x[2] * out[2] > 0) { put(a, na); put(c, nc); put(b, nb); } else { put(a, na); put(b, nb); put(c, nc); }
  };
  const TV = { tri: [[-50, -50], [50, -50], [-50, 50]], face: [[-50, -50], [50, -50], [-50, 50]], trap: [[-50, -50], [50, -50], [0, 50], [-50, 50]], flat: [[-50, -50], [50, -50], [0, 50]] };
  if (TV[g]) {
    const pts = TV[g], cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    for (const y of [-50, 50]) { const n = [0, Math.sign(y), 0]; for (let i = 1; i < pts.length - 1; i++) tri([pts[0][0], y, pts[0][1]], [pts[i][0], y, pts[i][1]], [pts[i + 1][0], y, pts[i + 1][1]], n, n, n, n); }
    for (let i = 0; i < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % pts.length]; let n = [z1 - z0, 0, -(x1 - x0)]; const l = Math.hypot(n[0], n[2]); n = [n[0] / l, 0, n[2] / l];
      if (n[0] * ((x0 + x1) / 2 - cx) + n[2] * ((z0 + z1) / 2 - cz) < 0) n = n.map(v => -v);
      tri([x0, -50, z0], [x1, -50, z1], [x1, 50, z1], n, n, n, n); tri([x0, -50, z0], [x1, 50, z1], [x0, 50, z0], n, n, n, n);
    }
  } else {
    const C = Math.cos, S = Math.sin, pi = Math.PI, vl = a => 1 - 0.13 * S(pi * a) ** 2 * (0.5 + 0.5 * S(5 * a + 1)) - 0.04 * S(pi * a) ** 2 * (0.5 + 0.5 * S(17 * a));
    const D = { round: [(a, c) => [-50 + 100 * C(a * pi / 2), -50 + 100 * S(a * pi / 2), -50 + 100 * c], 12, 1, (a, c, p) => [p[0] + 50, p[1] + 50, 0]],
      top: [(a, c) => [-50 + 100 * a, -50 * C(c * pi), -50 + 100 * S(c * pi) * vl(a)], 18, 12, (a, c, p) => [0, p[1], p[2] + 50]],
      mound: [(a, c) => [50 * C(c * pi / 2) * C(a * 2 * pi), 50 * C(c * pi / 2) * S(a * 2 * pi), -50 + 100 * S(c * pi / 2)], 24, 8, (a, c, p) => [p[0], p[1], p[2] + 50]],
      vroh: [(a, c) => { const r = 50 + 50 * C(c * pi); return [-50 + r * C(a * pi / 2), -50 + r * S(a * pi / 2), -50 + 100 * S(c * pi)]; }, 10, 12, (a, c, p) => [p[0] + 50 - 50 * C(a * pi / 2), p[1] + 50 - 50 * S(a * pi / 2), p[2] + 50]] }[g];
    const [fn, nu, nv, out] = D, V = [], NN = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const a = i / nu, c = j / nv, p = fn(a, c), e = 1e-3, A = fn(Math.min(a + e, 1), c).map((v, k) => v - fn(Math.max(a - e, 0), c)[k]), B = fn(a, Math.min(c + e, 1)).map((v, k) => v - fn(a, Math.max(c - e, 0))[k]);
      let n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]]; const l = Math.hypot(...n); n = l < 1e-7 ? [0, 0, 1] : n.map(v => v / l);
      const o = out(a, c, p); if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0) n = n.map(v => -v); V.push(p); NN.push(n);
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const q = [i * (nv + 1) + j, (i + 1) * (nv + 1) + j, (i + 1) * (nv + 1) + j + 1, i * (nv + 1) + j + 1];
      for (const t of [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]) { const o = [0, 1, 2].map(k => NN[t[0]][k] + NN[t[1]][k] + NN[t[2]][k]); tri(V[t[0]], V[t[1]], V[t[2]], NN[t[0]], NN[t[1]], NN[t[2]], o); }
    }
  }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); return G;
})());

// ---------------------------------------------------------------- glass with a room behind it (M_BG_WinRoom2 v4, RF = 2: floor and ceiling from the window)
const GL_C = 'varying vec3 rP; varying vec3 rW; flat varying vec3 rX; flat varying vec3 rY; flat varying vec3 rZ; flat varying vec3 rO; flat varying float rL;\n';
const GL_VM = `#include <begin_vertex>
mat4 rM = modelMatrix * instanceMatrix; rX = normalize(rM[0].xzy); rZ = normalize(rM[1].xzy); rY = normalize(rM[2].xzy); rO = rM[3].xzy * 100.0; rP = position.xzy * 100.0; rL = lit; rW = (rM * vec4(position, 1.0)).xzy * 100.0;
`;
const GL_F = GL_C + `uniform vec3 bMn; uniform vec3 bMx; uniform vec3 rLight; uniform float rInt;
vec3 room(vec3 camW) {
  vec3 Dw = normalize(rW - camW), d = vec3(dot(Dw, rX), dot(Dw, rY), dot(Dw, rZ)); vec2 mn = bMn.xy - 40.0, mx = bMx.xy + 40.0, ex = bMx.xy - bMn.xy;
  if (ex.x <= ex.y) { if (d.x > 0.0) mx.x = bMx.x + 450.0; else mn.x = bMn.x - 450.0; } else { if (d.y > 0.0) mx.y = bMx.y + 450.0; else mn.y = bMn.y - 450.0; }
  float hz = max(bMx.z - bMn.z, 235.0); vec3 a = vec3(mn, bMx.z - hz), b = vec3(mx, bMx.z + 45.0);
  vec3 Cw = rO + (bMn.x + bMx.x) * 0.5 * rX + (bMn.y + bMx.y) * 0.5 * rY; float h = fract(sin(dot(vec3(floor(Cw.xy / 37.0), floor(rO.z / 37.0)), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  d += (1.0 - step(1e-6, abs(d))) * 1e-6; vec3 T = (mix(a, b, step(0.0, d)) - rP) / d; bool fz = T.z <= T.x && T.z <= T.y, fx = !fz && T.x <= T.y;
  float tm = max(min(T.x, min(T.y, T.z)), 0.0); vec3 Rs = max(b - a, 1e-4), loc = clamp((rP + d * tm - a) / Rs, 0.0, 1.0); float h2 = fract(h * 91.73 + 0.31);
  vec3 L = rLight * rInt * (0.75 + 0.5 * fract(h * 7.13)); vec2 nl = max(floor(Rs.xy / 400.0 + 0.5), 1.0), cm = (fract(loc.xy * nl) - 0.5) * (Rs.xy / nl) / 100.0;
  float r2 = dot(cm, cm), dz = loc.z * Rs.z / 100.0 - (Rs.z / 100.0 - 0.15), lamp = 1.7 / (1.0 + 0.45 * (r2 + dz * dz)), v;
  if (fz) { if (d.z > 0.0) v = 0.02 + 0.1 * exp(-r2 * 1.1) + 3.0 * (1.0 - smoothstep(0.16, 0.26, r2)); else v = 0.012 + 0.1 * exp(-r2 * 0.44); }
  else {
    float side = fx ? 0.9 : 0.68, u = fx ? loc.y : loc.x, ns = max(floor((fx ? Rs.y : Rs.x) / 400.0 + 0.5), 1.0), seg = floor(u * ns), uu = fract(u * ns);
    float a0 = 0.1 + 0.45 * fract(h2 * 13.7 + side + seg * 0.37), w0 = 0.22 + 0.3 * fract(h2 * 5.3 + side * 3.1 + seg * 0.61), ht = 0.3 + 0.45 * fract(h2 * 2.9 + side * 1.7 + seg * 0.23);
    float furn = step(a0, uu) * step(uu, a0 + w0) * step(loc.z, ht); v = 0.22 * side * lamp * (0.3 + 0.7 * loc.z);
    float dx = fract(a0 + w0 + 0.12), door = step(dx, uu) * step(uu, dx + 0.18) * step(loc.z, 0.62) * (1.0 - furn);
    v = mix(v, v * 0.2, furn); v = mix(v, v * 0.5, door * step(0.5, fract(h2 * 3.3 + side + seg * 0.53))); v *= mix(0.55, 1.0, step(0.04, loc.z)) * mix(0.7, 1.0, step(loc.z, 0.96));
  }
  return mix(L * 0.05 * 0.5 * clamp(v, 0.0, 1.0), L * v, rL);
}
`;
const glass = (bb, light, int) => {                                     // light / int: kit styles (window code l<c>s<k>: PLACE_WINL, PLACE_WSTR)
  const m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.08 }), v = b => ({ value: new V3(b[0], b[2], b[1]).multiplyScalar(100) });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { bMn: v(bb[0]), bMx: v(bb[1]), rLight: { value: light ? new V3(...light) : new V3(1, 0.612, 0.268) }, rInt: { value: int == null ? 1.2 : int } });
    sh.vertexShader = 'attribute float lit;\n' + GL_C + rep(sh.vertexShader, '#include <begin_vertex>', GL_VM);
    sh.fragmentShader = GL_F + rep(sh.fragmentShader, '#include <emissivemap_fragment>', 'totalEmissiveRadiance += room(cameraPosition.xzy * 100.0);');
  };
  m.customProgramCacheKey = () => 'glass'; return m;
};

// ---------------------------------------------------------------- edges: grass (M_OkRastlina), dust (M_OkPrach), small things
const plant = () => ao('plant', new THREE.MeshStandardMaterial({ roughness: 0.72, side: THREE.DoubleSide, defines: { USE_UV: '' } }), sh => {
  sh.vertexShader = 'varying vec2 pU; flat varying float pR;\n' + rep(sh.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\npU = vec2(uv.x, 1.0 - uv.y); pR = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);');
  sh.fragmentShader = 'varying vec2 pU; flat varying float pR;\n' + rep(sh.fragmentShader, '#include <map_fragment>', `float ph = clamp(pU.y, 0.0, 1.0), pr = fract(pU.x * 7.31 + pR * 3.7), pd = fract(pU.x * 5.3 + pR * 2.1);
  vec3 pc = mix(vec3(.018, .030, .008), vec3(.085, .135, .028), pow(ph, 0.7)); pc = mix(pc, pc * vec3(1.35, 1.15, 0.6), clamp((pr - 0.6) * 2.0, 0.0, 1.0));
  pc = mix(pc, mix(vec3(.153, .1035, .045), vec3(.34, .23, .10), pd), step(2.5, pU.x)); diffuseColor.rgb = pc * mix(0.7, 1.25, pR) * mix(0.8, 1.2, pr) * 1.5;`);
});
const dust = async () => {
  const [a, k] = await Promise.all([tex('T_Podklad_A', 1), tex('T_OkPrach_M')]);
  return ao('dust', new THREE.MeshStandardMaterial({ map: a, roughness: 0.95, side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), sh => {
    sh.uniforms.msk = { value: k };
    sh.vertexShader = 'varying vec2 wU;\n' + rep(sh.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nwU = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = 'varying vec2 wU; uniform sampler2D msk;\n' + rep(sh.fragmentShader, '#include <map_fragment>', 'vec3 dc = texture2D(map, wU).rgb * vec3(1.9, 1.85, 1.75); diffuseColor.rgb = clamp(mix(vec3(dot(dc, vec3(0.3, 0.59, 0.11))), dc, 0.5), 0.0, 1.0); diffuseColor.a = texture2D(msk, vUv).r;');
  });
};
const flat = (c, r) => ao('part0', new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...c), roughness: r }));   // raw stand-ins of the engine (SM_Zn_Okno / Doplnok / Rastlina)
const lamp = () => ao('part0', new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(.6, .38, .12), roughness: .15, emissive: new THREE.Color().setRGB(1, .5455, .159), emissiveIntensity: 2.2 }));
const water = () => ao('part0', new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(.03, .05, .05), roughness: .05 }));
const ground = async () => {
  const [a, n, r] = await Promise.all([tex('T_Cesta_A', 1), tex('T_Cesta_N'), tex('T_Cesta_R')]);
  return ao('ground', new THREE.MeshStandardMaterial({ map: a, normalMap: n, roughnessMap: r, roughness: 1 }), sh => {
    sh.uniforms.gTint = U.gTint; sh.vertexShader = 'varying vec2 gU;\n' + rep(sh.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\ngU = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = 'uniform vec3 gTint; varying vec2 gU;\n' + rep(rep(sh.fragmentShader, '#include <map_fragment>', `float gd = length(gU - cameraPosition.xz); vec3 g1 = texture2D(map, vUv).rgb, g2 = texture2D(map, gU.yx * 0.047 + 0.37).rgb;
  float gl = dot(g2, vec3(0.3, 0.59, 0.11)) / 0.3; diffuseColor.rgb *= mix(g1 * mix(0.75, 1.25, clamp(gl * 0.5, 0.0, 1.0)), g2, smoothstep(8.0, 60.0, gd) * 0.75); diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.8) * gTint;`),
      '#include <fog_fragment>', 'float hz = 1.0 - exp(-gd * 0.0075); gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.80, 0.82, 0.83), hz * hz);');
  });
};
// streets (street.js): road, sidewalk and kerb of a street style (its T_Cesta / T_Chodnik / T_Obrubnik, uv in tiles from the geometry); st = null = Modern (drawn here)
const MOD = {};
const modTex = k => MOD[k] || (MOD[k] = (() => {
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); let s = k.length * 977;
  const r = () => (s = s * 48271 % 2147483647) / 2147483647;
  if (k === 'a') { g.fillStyle = '#3b3d3f'; g.fillRect(0, 0, n, n); for (let i = 0; i < 9000; i++) { const v = 40 + r() * 50 | 0; g.fillStyle = `rgb(${v},${v},${v + 2})`; g.fillRect(r() * n, r() * n, 1 + r() * 2, 1 + r() * 2); } }
  else if (k === 'w') { g.fillStyle = '#9d9c97'; g.fillRect(0, 0, n, n); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const v = 150 + r() * 22 | 0; g.fillStyle = `rgb(${v},${v - 2},${v - 7})`; g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60); }
    for (let i = 0; i < 4000; i++) { const v = 120 + r() * 70 | 0; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(r() * n, r() * n, 1, 1); } }
  else { g.fillStyle = '#b4b2ac'; g.fillRect(0, 0, n, n); for (let i = 0; i < 5000; i++) { const v = 140 + r() * 70 | 0; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(r() * n, r() * n, 1, 1); } g.fillStyle = 'rgba(60,60,60,.5)'; g.fillRect(0, 0, 2, n); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; return t;
})());
// Roman road (21. 12. 2026) = M_ZnUlica Mode 3 of UE (styles/_zona/ue_ulica.py): the tile on a hexagon grid, every grid point = the texture with a random
// offset and rotation, the blend takes the lighter stone (not the joint) -> no repeating pattern and no doubled stones. uv here = tiles (= p / Size in UE).
const HX = `
vec3 hxA; vec2 hxN; float hxR;
vec2 hxH(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
void hxRun() {
  vec2 p = vUv, gx = dFdx(p), gy = dFdy(p), sk = p * 3.4641, sw = vec2(sk.x - 0.57735 * sk.y, 1.1547 * sk.y), bs = floor(sw);
  vec3 t = vec3(fract(sw), 0.0); t.z = 1.0 - t.x - t.y; vec3 W; vec2 V[3];
  if (t.z > 0.0) { W = vec3(t.z, t.y, t.x); V[0] = bs; V[1] = bs + vec2(0.0, 1.0); V[2] = bs + vec2(1.0, 0.0); }
  else { W = vec3(-t.z, 1.0 - t.y, 1.0 - t.x); V[0] = bs + vec2(1.0, 1.0); V[1] = bs + vec2(1.0, 0.0); V[2] = bs + vec2(0.0, 1.0); }
  vec3 A[3]; vec2 N[3]; float R[3], Q[3];
  for (int i = 0; i < 3; i++) {
    vec2 h = hxH(V[i] * 0.731 + 3.17); float an = h.x * 6.2831853, cs = cos(an), sn = sin(an);
    vec2 ui = vec2(cs * p.x - sn * p.y, sn * p.x + cs * p.y) + h * 7.0, dx = vec2(cs * gx.x - sn * gx.y, sn * gx.x + cs * gx.y), dy = vec2(cs * gy.x - sn * gy.y, sn * gy.x + cs * gy.y);
    A[i] = textureGrad(map, ui, dx, dy).rgb; vec2 ni = textureGrad(normalMap, ui, dx, dy).xy * 2.0 - 1.0; N[i] = vec2(cs * ni.x + sn * ni.y, -sn * ni.x + cs * ni.y);
    R[i] = textureGrad(roughnessMap, ui, dx, dy).g; Q[i] = pow(W[i], 3.0) * pow(0.04 + dot(A[i], vec3(0.3, 0.59, 0.11)), 4.0);
  }
  float s = max(Q[0] + Q[1] + Q[2], 1e-6); for (int i = 0; i < 3; i++) Q[i] = pow(Q[i] / s, 2.2); s = Q[0] + Q[1] + Q[2];
  hxA = (A[0] * Q[0] + A[1] * Q[1] + A[2] * Q[2]) / s; hxN = (N[0] * Q[0] + N[1] * Q[1] + N[2] * Q[2]) / s; hxR = (R[0] * Q[0] + R[1] * Q[1] + R[2] * Q[2]) / s;
}
`;
const road = async (t, st) => {
  if (!st) return ao('road0', new THREE.MeshStandardMaterial({ map: modTex(t === 'T_Cesta' ? 'a' : t === 'T_Chodnik' ? 'w' : 'k'), roughness: .92 }));
  const [a, n, r] = await Promise.all([tex(t + '_A', 1, st), tex(t + '_N', 0, st), tex(t + '_R', 0, st)]);
  const m = new THREE.MeshStandardMaterial({ map: a, normalMap: n, roughnessMap: r, roughness: 1 });
  if (!(t === 'T_Cesta' && st.key === 'rimsky')) return ao('road', m);
  return ao('roadHex', m, sh => { let f = rep(sh.fragmentShader, 'void main() {', HX + 'void main() {\n  hxRun();');
    const C = THREE.ShaderChunk, ch = (inc, x, y) => { f = rep(f, '#include <' + inc + '>', rep(C[inc], x, y)); };   // chunks are not expanded yet here
    ch('map_fragment', 'vec4 sampledDiffuseColor = texture2D( map, vUv );', 'vec4 sampledDiffuseColor = vec4( hxA, 1.0 );');
    ch('normal_fragment_maps', 'vec3 mapN = texture2D( normalMap, vUv ).xyz * 2.0 - 1.0;', 'vec3 mapN = vec3( hxN, sqrt( max( 0.0, 1.0 - dot( hxN, hxN ) ) ) );');
    ch('roughnessmap_fragment', 'vec4 texelRoughness = texture2D( roughnessMap, vUv );', 'vec4 texelRoughness = vec4( hxR );'); sh.fragmentShader = f; });
};
// Sci-fi sidewalk under a kit building (20. 12. 2026, kvadre SM_Zn_<Style>_Zem, UE MI_ChodnikBud = M_ZnUlica Lokal 1): Sol's 4.8 m tile T_SciWalk in world metres,
// macro variation and the dirt mask T_SciWalk_Dirt at 11 m and 4.3 m (the stains do not repeat with the paving). Normal map DirectX + flipY false = normalScale (1, 1).
const SW_P = `varying vec3 swW; vec2 swUV;
float swH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float swN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(swH(i), swH(i + vec2(1.0, 0.0)), f.x), mix(swH(i + vec2(0.0, 1.0)), swH(i + vec2(1.0, 1.0)), f.x), f.y); }
uniform sampler2D swD;
`;
const sciwalk = async () => {
  const [a, n, r, d] = await Promise.all(['A', 'N', 'R', 'Dirt'].map((k, i) => tex('T_SciWalk_' + k, i === 0 ? 1 : 0, KT)));
  const m = new THREE.MeshStandardMaterial({ map: a, normalMap: n, roughnessMap: r, roughness: 1, color: new THREE.Color().setRGB(.74, .75, .77) });
  return ao('sciwalk', m, sh => {
    sh.uniforms.swD = { value: d };
    sh.vertexShader = 'varying vec3 swW;\n' + rep(sh.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\n{ mat4 swM = modelMatrix;\n#ifdef USE_INSTANCING\n swM = swM * instanceMatrix;\n#endif\n swW = (swM * vec4(position, 1.0)).xyz; }');
    let f = rep(sh.fragmentShader, '#include <uv_pars_fragment>', '#include <uv_pars_fragment>\n' + SW_P + '#define vUv swUV');
    f = rep(f, 'void main() {', 'void main() {\n  swUV = swW.xz / 4.8;');
    f = rep(f, '#include <map_fragment>', '#include <map_fragment>\n{ vec2 w = swW.xz; float mc = swN(w * 0.21) * 0.6 + swN(w * 0.63 + 7.3) * 0.4 - 0.5; diffuseColor.rgb *= 1.0 + 0.06 * mc * 2.6;\n'
      + '  vec2 a1 = w / 11.0, a2 = vec2(w.x * 0.803 - w.y * 0.596, w.x * 0.596 + w.y * 0.803) / 4.3; float s1 = texture2D(swD, a1).g, s2 = texture2D(swD, a2).g;\n'
      + '  float sp = clamp((s1 * 0.75 + s2 * 0.5 - 0.22) * 1.35, 0.0, 1.0); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.40, 0.36, 0.31), sp); swUV = vec2(sp, smoothstep(0.72, 0.95, s1)); }\n'
      + 'vec2 swS = swUV; swUV = swW.xz / 4.8;');
    sh.fragmentShader = rep(f, '#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(mix(roughnessFactor, 0.82, swS.x * 0.45) - 0.18 * swS.y, 0.0, 1.0);');
  });
};
const paint = () => ao('paint', new THREE.MeshStandardMaterial({ color: 0xd9d8d2, roughness: .7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
const glow = (c, k = 3) => ao('glow', new THREE.MeshStandardMaterial({ color: 0x222222, roughness: .4, emissive: new THREE.Color(c), emissiveIntensity: k }));   // k 1.2 = kit LED strips (3 burns to white)
// ---------------------------------------------------------------- kit styles (Classic / Navy / Military / Scrap): materials baked from UE by the glTF exporter
// (pack_mat.py): e = out/kit/mats.json entry {n, c, m, r, e, t, a, co, ds}; glTF textures: v down (flipY false like here), normal map OpenGL
// without tangents -> normalScale.y = -1 (= GLTFLoader). tint = Custom Primitive Data 16-19 of the key (plate colour, "!cr" / "!ca").
const KT = { base: 'out/kit/', tiny: {}, kit: 1 };                     // kit: 1 = view.js tex() takes the file from a kit pack when one was fetched
// ---------------------------------------------------------------- wear of the kit styles. BW_* = GLSL port of pcg/bgwear.hlsl (grime, drips, scuffs and rust from the
// edges of the part, scratches, grooves) for the materials with "bw" in mats.json; bK = wear factor of the key (0 / 0.25 / 0.5 / 1 / 1.6), bMn / bMx = bounds of the
// model (UE cm). One material per model (the bounds), one program for all.
const BW_V = 'varying vec3 bLP; varying vec3 bWP; flat varying vec3 bAX; flat varying vec3 bAY; flat varying vec3 bAZ; flat varying float bPR;\n';
const BW_VM = `#include <begin_vertex>
mat4 bwM = modelMatrix * instanceMatrix; bAX = bwM[0].xzy; bAY = bwM[2].xzy; bAZ = bwM[1].xzy; bLP = position.xzy * 100.0; bWP = (bwM * vec4(position, 1.0)).xzy * 100.0; bPR = fract(sin(dot(bwM[3].xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);`;
const BW_F = BW_V + `uniform vec3 bMn; uniform vec3 bMx; uniform float bK; uniform float bF; vec3 bTW;
float bH(vec2 q) { q = fract(q * vec2(123.34, 456.21)); q += dot(q, q + 45.32); return fract(q.x * q.y); }
float bI(ivec2 p) { uint v = uint(p.x) * 1597334677u ^ uint(p.y) * 3812015801u; v = v * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; v = (v >> 22u) ^ v; return float(v >> 8) * (1.0 / 16777216.0); }
float bN(vec2 q) { vec2 fi = floor(q), f = q - fi; f = f * f * (3.0 - 2.0 * f); ivec2 i = ivec2(fi); return mix(mix(bI(i), bI(i + ivec2(1, 0)), f.x), mix(bI(i + ivec2(0, 1)), bI(i + ivec2(1, 1)), f.x), f.y); }
float bS(float x) { return clamp(x, 0.0, 1.0); }
float bC(vec3 v, int i) { return i == 0 ? v.x : i == 1 ? v.y : v.z; }
void bgWear(inout vec3 col, inout float ro, inout float me, vec3 n) {
  bTW = vec3(0.0); float kc = min(bK, 1.6); if (kc <= 0.001) return;
  float vert = bS((0.8 - abs(n.z)) / 0.3); vec3 th = cross(vec3(0.0, 0.0, 1.0), n); float tl = length(th); th = tl > 1e-3 ? th / tl : vec3(1.0, 0.0, 0.0);
  bool wall = vert > 0.5; vec3 au = wall ? th : vec3(1.0, 0.0, 0.0), av = wall ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0); vec2 q = vec2(dot(bWP, au), dot(bWP, av));
  vec3 L0 = max(vec3(length(bAX), length(bAY), length(bAZ)), 1e-4);
  if (wall) {
    vec3 OP = bWP - (bLP.x * bAX + bLP.y * bAY + bLP.z * bAZ), hx = vec3(bAX.xy, 0.0), hy = vec3(bAY.xy, 0.0), hz = vec3(bAZ.xy, 0.0); float lx = length(hx), ly = length(hy), lz = length(hz);
    hx = lx > 1e-4 ? hx / lx : vec3(0.0); hy = ly > 1e-4 ? hy / ly : vec3(0.0); hz = lz > 1e-4 ? hz / lz : vec3(0.0); float dx = dot(au, hx), dy = dot(au, hy), dz = dot(au, hz);
    vec3 rf = abs(dx) >= abs(dy) && abs(dx) >= abs(dz) ? hx * sign(dx) : abs(dy) >= abs(dz) ? hy * sign(dy) : hz * sign(dz); if (dot(rf, rf) > 0.5) q.x = dot(bWP - OP, au) + dot(OP, rf);
  }
  vec3 ext = (bMx - bMn) * L0, dlo = (bLP - bMn) * L0, dhi = (bMx - bLP) * L0, de = min(dlo, dhi), al = vec3(abs(dot(n, bAX)), abs(dot(n, bAY)), abs(dot(n, bAZ))) / L0;
  int ti = al.x >= al.y && al.x >= al.z ? 0 : al.y >= al.z ? 1 : 2, a1 = ti == 0 ? 1 : 0, a2 = ti == 2 ? 1 : 2;
  float e1 = bC(ext, a1), e2 = bC(ext, a2), edge = min(bC(de, a1), bC(de, a2)), nf = bS((min(e1, e2) - 15.0) / 110.0), dtop = -1.0, uh = 0.0, wid = 0.0; bool thin = min(e1, e2) < 30.0;
  if (bF > 0.5) { float px1 = bF > 1.5 ? 99.7 : 64.7, pz1 = bF > 1.5 ? 243.3 : 228.3, ax = abs(bLP.x), dp = min(min(ax - 13.3, px1 - ax), min(bLP.z - 51.9, pz1 - bLP.z));   // Hard sci-fi door: edges of the blue
    if (dp > -1.0) edge = min(edge, max(dp, 0.0)); }                  // leaf panels count as part edges (bgwear.hlsl "face", 20. 12.; bF 1 = SM_HsNavyDoor, 2 = _W)
  vec3 up = vec3(bAX.z, bAY.z, bAZ.z) / L0; float z1 = bC(up, a1), z2 = bC(up, a2); bool f1 = abs(z1) >= abs(z2); int vi = f1 ? a1 : a2, hi = f1 ? a2 : a1; float vz = f1 ? z1 : z2;
  if (abs(vz) > 0.7) { dtop = vz > 0.0 ? bC(dhi, vi) : bC(dlo, vi); uh = bC(dlo, hi); wid = bC(ext, hi); }
  float gr = bS((bN(q / 160.0) * 0.65 + bN(q / 45.0 + 7.3) * 0.35 - 0.48) * 2.2) * bS(kc * 0.7); col *= 1.0 - 0.38 * gr; ro = mix(ro, max(ro, 0.8), gr * 0.6);
  float drip = 0.0;
  if (vert > 0.01) {
    for (int L = 0; L < 2; L++) {
      float fl = float(L), cw = L == 0 ? 11.0 : 26.0, c0 = floor(q.x / cw), cx = q.x / cw + sin(q.y * 0.045 + bH(vec2(c0, 5.0 + fl)) * 6.28) * 0.18, ci = floor(cx), fx = fract(cx), r0 = bH(vec2(ci, 11.0 + fl * 7.0));
      if (r0 < bS(0.05 + 0.15 * kc) * (L == 0 ? 1.0 : 0.7)) {
        float bh = 220.0 + 180.0 * bH(vec2(ci, 3.0 + fl)), zz = q.y + r0 * 997.0, bi = floor(zz / bh), len = (50.0 + 230.0 * bH(vec2(ci, bi + 21.0 + fl))) * (0.55 + 0.45 * kc), t = ((bi + 1.0) * bh - zz) / len, wd = 0.35 + 0.45 * bH(vec2(ci, bi + 31.0));
        float pf = smoothstep(0.0, 1.0, bS(1.0 - abs(fx - 0.5) / max(0.5 * wd * (1.0 - 0.45 * bS(t)), 0.02))), s = t < 1.0 ? pow(bS(1.0 - t), 1.4) : 0.0; s *= 0.55 + 0.45 * bN(vec2(cx * 3.0, q.y / 9.0)); drip = max(drip, pf * s * (0.5 + 0.5 * bH(vec2(ci, bi + 41.0))));
      }
    }
    drip *= vert; col = mix(col, col * vec3(0.38, 0.33, 0.27), drip * bS(0.55 + 0.3 * kc)); ro = mix(ro, max(ro, 0.72), drip * 0.7);
  }
  float fw = max(length(dFdx(bWP)), length(dFdy(bWP))), down = bS((-n.z - 0.4) / 0.4), far = bS(2.0 - fw / 2.5);
  vec2 qr = vec2(0.8 * q.x - 0.6 * q.y, 0.6 * q.x + 0.8 * q.y), qs = vec2(0.47 * q.x + 0.88 * q.y, -0.88 * q.x + 0.47 * q.y);
  if (far > 0.0) {
    float sm = bN(qs / 60.0 + 1.7), sn = mix(0.5, bN(qr / 7.0 + 3.1) * 0.65 + mix(0.5, bN(qs / 2.4 + 9.4), bS(2.0 - fw / 0.8)) * 0.35, far), ew = thin ? 0.45 : exp(-edge / (3.0 + 4.0 * kc));
    float sc = bS((sn - (0.86 - 0.08 * kc - 0.24 * ew * nf)) * 6.0) * bS(kc) * (thin ? 0.15 * bS((sm - 0.5) * 3.0) : (0.06 + 0.94 * ew * nf) * mix(0.15, 1.0, nf)) * (1.0 - down), core = bS((sn - (0.9 - 0.05 * kc)) * 12.0);
    col = mix(col, mix(col * 0.35, vec3(0.40, 0.41, 0.42), core), sc * 0.85); ro = mix(ro, 0.6, sc * 0.5); me = mix(me, 0.8, sc * core * 0.6);
  }
  if (!thin) { float rim = bS(1.0 - edge / (0.5 + 0.7 * kc)) * bS(bN(qr / 4.0 + 5.1) * 1.8 - 0.45) * bS(kc) * mix(0.3, 1.0, nf); col = mix(col, vec3(0.44, 0.45, 0.46), rim * 0.7); ro = mix(ro, 0.35, rim); me = mix(me, 0.85, rim * 0.8); }
  if (dtop >= 0.0 && vert > 0.3) {
    float rd = 0.0, sd = bPR * 917.0, cw = thin ? max(wid, 4.0) : 8.0, ci = floor(uh / cw), fx = fract(uh / cw), r0 = bH(vec2(ci + sd, 3.7));
    if (r0 < (thin ? bS(0.06 + 0.22 * kc) : bS(0.05 + 0.25 * kc) * mix(0.3, 1.0, nf))) {
      float len = (25.0 + 170.0 * bH(vec2(ci + sd, 8.1))) * (0.5 + 0.5 * kc), t = dtop / len, wd = thin ? 0.45 + 0.3 * bH(vec2(ci + sd, 5.3)) : 0.3 + 0.4 * bH(vec2(ci + sd, 5.3)), of = 0.12 * sin(dtop * 0.06 + r0 * 20.0);
      float pf = smoothstep(0.0, 1.0, bS(1.0 - abs(fx - 0.5 + of) / max(0.5 * wd * (1.0 - 0.5 * bS(t)), 0.02))), s = t < 1.0 ? pow(bS(1.0 - t), 1.2) : 0.0; rd = pf * s * (0.55 + 0.45 * bN(vec2(uh * 0.3, dtop / 8.0)));
    }
    if (!thin) rd = max(rd, bS(1.0 - dtop / (1.5 + 2.0 * kc)) * bS(bN(vec2(uh / 6.0 + sd, 2.0)) * 2.0 - 0.8) * 0.8 * bS(kc));
    rd *= bS(vert * 2.0); col = mix(col, mix(col * 0.45, vec3(0.30, 0.13, 0.045), 0.7), rd * bS(0.35 + 0.45 * kc)); ro = mix(ro, 0.8, rd * 0.6); me = mix(me, 0.0, rd * 0.6);
  }
  float sk = bS(1.6 - fw / 0.5);
  if (sk > 0.0) {
    float scr = 0.0, cs = 26.0; vec2 cq = q / cs, ci = floor(cq), fl = (cq - ci) * cs;
    for (int s = 0; s < 3; s++) { vec2 sd = ci + vec2(float(s) * 17.31, float(s) * 5.77);
      if (bH(sd + 0.13) < bS(0.05 + 0.15 * kc)) { float hl = 2.0 + 9.0 * bH(sd + 6.3), a = (bH(sd + 4.1) - 0.5) * (wall ? 0.9 : 3.14); vec2 c0 = hl + (cs - 2.0 * hl) * vec2(bH(sd + 1.7), bH(sd + 2.9)), d = vec2(cos(a), sin(a)), pp = fl - c0;
        scr = max(scr, bS(1.0 - abs(dot(pp, vec2(-d.y, d.x))) / (0.09 + 0.12 * bH(sd + 7.7))) * bS((hl - abs(dot(pp, d))) / 1.2) * (0.6 + 0.4 * bH(sd + 8.8))); } }
    scr *= sk; col = mix(col, vec3(0.46, 0.47, 0.48), scr * 0.6); ro = mix(ro, 0.32, scr); me = mix(me, 1.0, scr * 0.8);
  }
  float gk = bS(1.8 - fw / 1.2);
  if (gk > 0.0) {
    float cs = 140.0; vec2 cq = q / cs, ci = floor(cq), fl = (cq - ci) * cs, sd = ci + 31.7;
    if (bH(sd) < bS(0.04 + 0.22 * kc)) { float hl = 18.0 + 45.0 * bH(sd + 1.1), a = (bH(sd + 4.4) - 0.5) * 0.7; vec2 c0 = vec2(hl + (cs - 2.0 * hl) * bH(sd + 2.2), 8.0 + (cs - 16.0) * bH(sd + 3.3)), d = vec2(cos(a), sin(a)), pp = fl - c0, gd = vec2(-d.y, d.x); float pr = dot(pp, gd);
      float g = bS(1.0 - abs(pr) / (0.35 + 0.4 * bH(sd + 5.5))) * bS((hl - abs(dot(pp, d))) / 4.0) * gk; col *= 1.0 - 0.5 * g; ro = mix(ro, 0.85, g * 0.5); bTW = (gd.x * au + gd.y * av) * (pr < 0.0 ? 1.0 : -1.0) * g * 0.7; }
  }
  col = max(col, 0.0); ro = bS(ro); me = bS(me);
}
`;
const bwMat = (m, k, bb, face, fx) => ao(fx ? 'kitwd' : 'kitw', m, sh => { if (fx) fx(sh);
  const v = b => ({ value: new V3(b[0], b[2], b[1]).multiplyScalar(100) }); Object.assign(sh.uniforms, { bMn: v(bb[0]), bMx: v(bb[1]), bK: { value: k }, bF: { value: face || 0 } });
  sh.vertexShader = BW_V + rep(sh.vertexShader, '#include <begin_vertex>', BW_VM);
  sh.fragmentShader = BW_F + rep(rep(sh.fragmentShader, '#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nbgWear(diffuseColor.rgb, roughnessFactor, metalnessFactor, inverseTransformDirection(normalize(vNormal), viewMatrix).xzy);'),
    '#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(bTW.xzy, 0.0)).xyz);');
});
// Classic plates M_HI_Plate (ue_plate.py): UV = size of the plate (whole part, dm, + 128 * its number) and the place on it (fraction); chipped paint and scratches
// at all four edges (HI_PE), dirt drips and rust from the top edge (HI_Edge), darker sides (number > 15). pK = ScrK, EdgeK, DripK, RustK of the level.
const PL_F = `uniform sampler2D pBC, pM, pEd, pPe; uniform vec3 pT, pS; uniform vec4 pK; uniform float pR; vec3 plC; float plR;
void plate(vec2 UV) {
  vec2 f = floor(UV); float Wm = f.x * 0.1, rid = floor(f.y / 128.0), Hm = (f.y - rid * 128.0) * 0.1; vec2 t = clamp((fract(UV) - 0.05) / 0.9, 0.0, 1.0); float x = t.x * Wm, y = t.y * Hm;
  vec2 uv = vec2(x + rid * 1.37, y + rid * 0.61), dX = dFdx(UV) / 0.9, dY = dFdy(UV) / 0.9, gx = clamp(dX, -0.5, 0.5) * vec2(Wm, Hm), gy = clamp(dY, -0.5, 0.5) * vec2(Wm, Hm);
  float de = textureGrad(pM, uv * 0.5, gx * 0.5, gy * 0.5).r, rr = textureGrad(pM, uv * 0.125, gx * 0.125, gy * 0.125).g;
  vec3 C = textureGrad(pBC, uv * 0.125, gx * 0.125, gy * 0.125).rgb * pT * 0.97 * mix(0.86, 1.14, de); float Ro = rr * pR * mix(0.85, 1.2, de) * 1.08, s = rid * 0.173;
  vec3 eT = textureGrad(pEd, vec2(x * 0.25 + s, y * 0.5), vec2(gx.x * 0.25, gx.y * 0.5), vec2(gy.x * 0.25, gy.y * 0.5)).rgb; eT = max(eT, textureGrad(pEd, vec2(x / 5.7 + s * 2.3 + 0.37, y * 0.5), vec2(gx.x / 5.7, gx.y * 0.5), vec2(gy.x / 5.7, gy.y * 0.5)).rgb);
  float bt = step(Hm * 0.5, y), sd = step(Wm * 0.5, x);
  vec3 eH = textureGrad(pPe, vec2(x * 0.125 + s + bt * 0.37, clamp(min(y, Hm - y) * 2.0, 0.004, 0.99)), vec2(gx.x * 0.125, gx.y * 2.0), vec2(gy.x * 0.125, gy.y * 2.0)).rgb;
  vec3 eV = textureGrad(pPe, vec2(y * 0.125 + s * 1.9 + 0.21 + sd * 0.53, clamp(min(x, Wm - x) * 2.0, 0.004, 0.99)), vec2(gx.y * 0.125, gx.x * 2.0), vec2(gy.y * 0.125, gy.x * 2.0)).rgb, e = max(eH, eV);
  float chip = clamp(e.r * pK.x, 0.0, 1.0), scr = clamp(e.b * pK.x * 0.8, 0.0, 1.0), dirt = clamp(max(e.g * 0.9 * pK.y, eT.r * pK.z), 0.0, 1.0);
  plC = C * mix(vec3(1.0), vec3(0.35, 0.31, 0.26), dirt); plC = mix(plC, vec3(0.36, 0.17, 0.07), clamp(eT.g * pK.w, 0.0, 1.0) * 0.6); plC *= mix(1.0, 0.6, step(15.5, rid)); plC = mix(plC, pS, max(chip, scr));
  plR = clamp(Ro + 0.25 * dirt + 0.15 * chip - 0.2 * scr, 0.0, 1.0);
}
`;
const plate = async (e, tint) => {
  const p = e.pl, [a, b, c, d] = await Promise.all([tex('HI_BC', 1, KT), tex('HI_M', 0, KT), tex('HI_Edge', 0, KT), tex('HI_PE', 0, KT)]), T = new V3(...p.t); if (tint) T.multiply(new V3(tint[0], tint[1], tint[2]));
  return ao('plate', new THREE.MeshStandardMaterial({ metalness: e.m, roughness: 1, defines: { USE_UV: '' } }), sh => {
    Object.assign(sh.uniforms, { pBC: { value: a }, pM: { value: b }, pEd: { value: c }, pPe: { value: d }, pT: { value: T }, pS: { value: new V3(...p.s) }, pK: { value: new THREE.Vector4(...p.k) }, pR: { value: p.r } });
    sh.fragmentShader = PL_F + rep(rep(sh.fragmentShader, '#include <map_fragment>', 'plate(vUv); diffuseColor.rgb = plC;'), '#include <roughnessmap_fragment>', 'float roughnessFactor = plR;');
  });
};
// Hard sci-fi door paint (M_NDoor NDoorTint, ue_ndoor_mat.py, 13. 12.): the painted strips of the atlas (U < 0.488) = brightness of the texture / 0.343 * colour
// of the door (Place.cpp plc_door_rgb, sRGB -> linear like FLinearColor(FColor) in BuildGenPlace); steel, seals, handles and lights stay.
const doorFx = dt => { const c = new THREE.Color().setHex(dt).convertSRGBToLinear(); return sh => { sh.uniforms.dT = { value: c };
  sh.fragmentShader = 'uniform vec3 dT;\n' + rep(sh.fragmentShader, '#include <map_fragment>', '#include <map_fragment>\nif (vUv.x < 0.488) diffuseColor.rgb = dT * (dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / 0.343);'); }; };
const kit = async (e, tint, wk, bb, face, dt) => {
  if (e.pl) return plate(e, tint);
  const T = (f, srgb) => e.t.includes(f) ? tex(e.n + '_' + f, srgb, KT) : null;
  const [A, R, N, E] = await Promise.all([T('A', 1), T('R', 0), T('N', 0), T('E', 1)]);
  const c = new THREE.Color().setRGB(e.c[0], e.c[1], e.c[2]); if (tint) c.multiply(new THREE.Color().setRGB(tint[0], tint[1], tint[2]));
  const ek = Math.max(...e.e) > 1 ? 1.6 / Math.max(...e.e) : 1;    // UE emissive (auto exposure in daylight) -> this page's fixed exposure
  const m = new THREE.MeshStandardMaterial({ color: c, metalness: e.m, roughness: e.r, emissive: new THREE.Color().setRGB(e.e[0] * ek, e.e[1] * ek, e.e[2] * ek) });
  if (A) m.map = A; if (R) { m.roughnessMap = R; m.metalnessMap = R; } if (N) { m.normalMap = N; m.normalScale.set(1, -1); } if (E) m.emissiveMap = E;
  if (e.a === 'BLEND') { m.transparent = true; m.opacity = e.c[3]; m.depthWrite = false; }
  if (e.a === 'MASK') { m.alphaTest = e.co || 0.5; m.side = THREE.DoubleSide; m.userData.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: A, alphaTest: e.co || 0.5, side: THREE.DoubleSide }); }
  if (e.ds) m.side = THREE.DoubleSide;
  const fx = dt != null && dt >= 0 && A ? doorFx(dt) : null;
  return e.bw && wk > .001 ? bwMat(m, wk, bb, face, fx) : fx ? ao('kitd', m, fx) : ao('kit', m);
};
// Scrap sheets (M_BG_Scrap): GLSL port of pcg/scrap3.hlsl v3 - colour and kind in the UV (x = 100 * colour + ..., y = 100 * kind + ...),
// rust / holes / runs / grime from Sol's masks, photo scans of paint / zinc / rust (textures Scr_* from pack_mat.py). k = wear (CPD 0 = Place wear_factor).
const SCR = ['PD', 'PN', 'GD', 'GN', 'MF', 'MC', 'ME', 'RD', 'RN', 'RO', 'DT'];
const SCR_F = `uniform sampler2D sPD, sPN, sGD, sGN, sMF, sMC, sME, sRD, sRN, sRO, sDT; uniform float sK; vec3 sCol, sN; float sA, sMet, sRgh;
vec3 sTint(int i) { return i == 0 ? vec3(0.557, 0.231, 0.165) : i == 1 ? vec3(0.373, 0.494, 0.588) : i == 2 ? vec3(0.549, 0.565, 0.576) : i == 3 ? vec3(0.420, 0.420, 0.243)
  : i == 4 ? vec3(0.788, 0.737, 0.592) : i == 5 ? vec3(0.235, 0.239, 0.243) : vec3(0.35, 0.2, 0.12); }
void scrapEval(vec2 UV) {
  float vy = 1.0 - UV.y, c = floor(UV.x / 100.0), kind = floor(vy / 100.0); vec2 p = vec2(UV.x - c * 100.0, vy - kind * 100.0) * 240.0, t = UV;
  bool frm = kind > 3.5 && kind < 4.5, gri = kind > 4.5; vec2 t2 = UV * (frm ? 5.0 : gri ? 7.0 : 2.0);
  int ci = int(clamp(c, 0.0, 6.0)); bool galv = ci == 2, bare = ci == 6, rim = kind > 1.5 && kind < 2.5, cs = kind > 0.5 && kind < 1.5;
  float k = max(sK, 0.0);
  float wk = k < 0.25 ? mix(0.08, 0.30, k / 0.25) : k < 0.5 ? mix(0.30, 0.55, (k - 0.25) / 0.25) : k < 1.0 ? mix(0.55, 0.80, (k - 0.5) / 0.5) : mix(0.80, 0.92, clamp((k - 1.0) / 0.6, 0.0, 1.0));
  float wh = k < 0.25 ? 0.0 : k < 0.5 ? mix(0.0, 0.04, (k - 0.25) / 0.25) : k < 1.0 ? mix(0.04, 0.12, (k - 0.5) / 0.5) : mix(0.12, 0.16, clamp((k - 1.0) / 0.6, 0.0, 1.0));
  wk = max(wk, 0.16);
  vec4 M = cs ? texture2D(sMC, t) : texture2D(sMF, frm ? t * 3.0 : t), Dt = texture2D(sDT, t2);
  float e = (Dt.g - 0.5) * 0.16 + (Dt.r - 0.5) * 0.06, wf = (wk * 0.82 - 0.03) * (frm ? 1.08 : 1.0), faceR = clamp((wf - M.r + e) * 28.0, 0.0, 1.0);
  vec4 E = texture2D(sME, vec2((p.x + p.y) / 100.0, 0.3)); float edgeR = clamp((wk + 0.25 - E.r + e) * 20.0, 0.0, 1.0);
  float rust = rim ? max(faceR, edgeR) : faceR; if (bare || gri) rust = 1.0;
  float hole = ((M.g < wh && faceR > 0.5) || (rim && E.g < 2.0 * wh && edgeR > 0.5)) ? 1.0 : 0.0;
  vec3 tint = pow(sTint(ci), vec3(2.2)); vec4 pd = texture2D(sPD, t2); vec3 gd = texture2D(sGD, t2).rgb;
  vec3 paint = galv ? gd : mix(pd.rgb * tint * 2.0, pd.rgb, pd.a); if (frm) paint *= 0.68;
  vec3 R = texture2D(sRD, t2).rgb;
  float halo = clamp((wf - M.r + e + 0.07) * 10.0, 0.0, 1.0) * (1.0 - rust), scratch = Dt.b * clamp(wk * 2.2, 0.0, 1.0) * (1.0 - rust);
  vec3 col = mix(paint, paint * vec3(0.58, 0.42, 0.32), halo * 0.65); col = mix(col, R * 0.9, scratch * 0.85);
  float lip = clamp(1.0 - abs((wf - M.r + e) * 28.0 + 0.6), 0.0, 1.0) * (1.0 - rust) * (galv ? 0.0 : 1.0);
  col = mix(col, paint * 1.35 + 0.02, lip * 0.5); col = mix(col, R, rust);
  col = mix(col, col * vec3(0.45, 0.32, 0.24), M.b * clamp(wk * 1.6, 0.0, 1.0) * 0.6);
  col *= 1.0 - 0.32 * M.a * (0.55 + 0.45 * Dt.a); col *= 1.0 - 0.2 * (rim ? 1.0 : 0.0);
  float gR = clamp((wk * 0.7 - M.r + e) * 12.0, 0.0, 1.0);
  if (gri) col = mix(vec3(0.022, 0.021, 0.02) * (0.8 + 0.4 * Dt.a), R * vec3(0.5, 0.4, 0.34), gR);
  vec2 rn = texture2D(sRN, t2).rg * 2.0 - 1.0; vec3 nR = vec3(rn, sqrt(clamp(1.0 - dot(rn, rn), 0.0, 1.0)));
  vec2 pn = (galv ? texture2D(sGN, t2).rg : texture2D(sPN, t2).rg) * 2.0 - 1.0; vec3 nP = vec3(pn, sqrt(clamp(1.0 - dot(pn, pn), 0.0, 1.0)));
  sN = normalize(mix(nP, nR, clamp(rust + scratch * 0.6, 0.0, 1.0)));
  vec3 ro = texture2D(sRO, t2).rgb;
  float pr = galv ? 0.42 + 0.15 * Dt.a : mix(0.5 + 0.22 * Dt.a + 0.15 * halo, 0.88, frm ? 0.0 : pd.a); if (frm) pr = 0.38 + 0.2 * Dt.a;
  sRgh = mix(pr, ro.g, rust); sMet = galv ? 0.65 * (1.0 - rust) : gri ? 0.6 * (1.0 - gR) : 0.0;
  if (gri) { sRgh = mix(0.42 + 0.15 * Dt.a, ro.g, gR); sN = normalize(mix(vec3(0.0, 0.0, 1.0), nR, 0.4 + 0.6 * gR)); }
  sCol = col; sA = 1.0 - hole;
}
`;
const scrap = async k => {
  const T = await Promise.all(SCR.map(n => tex('Scr_' + n, /^(PD|GD|RD)$/.test(n) ? 1 : 0, KT)));
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, normalMap: T[8] });            // normalMap only turns perturbNormal2Arb on
  m.userData.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  return ao('scrap', m, sh => {
    SCR.forEach((n, i) => { sh.uniforms['s' + n] = { value: T[i] }; }); sh.uniforms.sK = { value: k };
    sh.fragmentShader = SCR_F + rep(rep(rep(rep(sh.fragmentShader, '#include <map_fragment>', 'scrapEval(vUv); if (sA < 0.5) discard; diffuseColor.rgb = sCol;'),
      '#include <roughnessmap_fragment>', 'float roughnessFactor = sRgh;'), '#include <metalnessmap_fragment>', 'float metalnessFactor = sMet;'),
      '#include <normal_fragment_maps>', 'normal = perturbNormal2Arb( - vViewPosition, normal, vec3(sN.xy * normalScale, sN.z), faceDirection );');
  });
};
const darkGlass = () => ao('dglass', new THREE.MeshStandardMaterial({ color: 0x030406, roughness: .06, metalness: .3 }));
const missing = () => ao('part0', new THREE.MeshStandardMaterial({ color: 0x7a7c80, roughness: .8 }));
return { part, box, flat, shapeGeo, glass, plant, dust, lamp, water, ground, road, paint, glow, kit, darkGlass, missing, scrap, sciwalk };
};
