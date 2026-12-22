/* bghist.js - randomizer of HISTORICAL buildings (19. 12. 2026), one for all historical styles (Medieval 20, Victorian 21, Roman 22,
   Western 23, Egypt 24). User: "one for all is enough ... it need not use the rule with the casing in metal or the stairs" - access to every
   floor is therefore not enforced (doors and interior are handled by the zone engine), stairs only where they belong (galleries, terraces).
   Configuration templates: ref/hist_1.png, ref/hist_2.png (Gemini, 31 assemblies). UMD like bgrand.js: window.BGHist / require.
   The style changes only the numbers (floor heights, wing depth, roof pitch, flat roofs), the assemblies are shared.
   Wings interpenetrate up to the ridge (half the depth) - the roofs thereby merge into a valley. Coordinates as in the panel, building front = y 0. */
(function (root, factory){
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BGHist = factory();
})(typeof self !== 'undefined' ? self : this, function (){
  'use strict';
  const PT = 0.3, EPS = 1e-6;
  const r2 = v => Math.round(v * 2) / 2, r1 = v => Math.round(v * 10) / 10, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  /* f0 / f = ground floor / floor, s = wing depth [from, to], k = roof height per meter of half depth, rmax = highest roof,
     n = [floors usually at most, extra for towers], flat = share of flat roofs, cyl = round towers, gal = wooden galleries, jet = overhangs */
  const ST = {
    20: {name: 'Medieval', name_sk: 'Stredovek', f0: 3.6, f: 3.0, s: [6, 9.5],  k: 1.43, rmax: 99,  n: [4, 3], flat: 0,    cyl: 0.8,  gal: 0.6,  jet: 0.6},
    21: {name: 'Victorian', name_sk: 'Viktoriánsky', f0: 3.6, f: 3.3, s: [7, 10.5], k: 1.19, rmax: 99,  n: [5, 3], flat: 0.1,  cyl: 0.6,  gal: 0.15, jet: 0.1},
    22: {name: 'Roman', name_sk: 'Rímsky', f0: 4.2, f: 3.2, s: [7, 13],   k: 0.40, rmax: 99,  n: [5, 2], flat: 0.15, cyl: 0.3,  gal: 0.4,  jet: 0.1},
    23: {name: 'Western',      f0: 3.6, f: 3.2, s: [6.5, 11], k: 0.51, rmax: 2.7, n: [3, 2], flat: 0.12, cyl: 0.3,  gal: 0.7,  jet: 0},
    24: {name: 'Egypt',        f0: 3.2, f: 3.0, s: [6, 13],   k: 0,    rmax: 0,   n: [4, 3], flat: 1,    cyl: 0.12, gal: 0.3,  jet: 0.15}
  };
  function hash2(a, b){
    let h = (a ^ 0x9e3779b9) >>> 0; h = Math.imul(h ^ (b * 0x27d4eb2d + 0x165667b1), 0x85ebca6b) >>> 0;
    h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16; return h >>> 0;
  }
  function Rng(a){
    const f = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    for (let i = 0; i < 4; i++) f();
    return {f, range: (p, q) => p + (q - p) * f(), rr: (p, q) => q <= p ? r2(p) : r2(p + (q - p) * f()), int: (p, q) => q <= p ? p : p + Math.floor((q - p + 1) * f()),
      pick: l => l[Math.floor(l.length * f())], chance: p => f() < p,
      shuffle: l => { for (let i = l.length - 1; i > 0; i--){ const j = Math.floor(f() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; }};
  }

  /* ---------------- hmota ---------------- */
  function M(W, D, H, st, R){ this.W = W; this.D = D; this.H = H; this.st = st; this.S = ST[st]; this.R = R; this.P = []; this.o = [0, 0]; this.flat = null; this.fill = false; }
  const P_ = M.prototype;
  P_.hOf = function (n, up){ return r1((up ? 0 : this.S.f0) + (up ? n : n - 1) * this.S.f); };                // wall height for n floors (up = the box does not stand on the ground)
  P_.isFlat = function (l, w){ return this.S.flat >= 1 || this.flat === true || Math.min(l, w) > this.S.s[1] + 3.5; };
  P_.roofH = function (l, w, flat){ return flat || this.isFlat(l, w) ? 1 : Math.min(this.S.rmax, Math.min(l, w) / 2 * this.S.k); };
  /* most floors of footprint l x w under the ceiling of height H; add = extra over ordinary houses (tower) */
  P_.maxN = function (l, w, add, flat){
    const S = this.S, free = this.H - this.roofH(l, w, flat), n = 1 + Math.floor((free - S.f0) / S.f + EPS), big = this.H > 30 ? Math.floor((this.H - 30) / 9) : 0;
    return clamp(n, 1, S.n[0] + big + (add || 0));
  };
  P_.n = function (l, w, a, b){ const m = this.maxN(l, w); return clamp(Math.round(m * this.R.range(a == null ? 0.55 : a, b == null ? 1 : b)), 1, m); };
  P_.pod = function (n, a){ return clamp(n, 1, Math.max(1, this.maxN(a, a, this.S.n[1]) - 2)); };   // wings next to an a x a tower: the tower must be taller than them
  P_.sp = function (a, b, lim){ const s = this.S.s, v = this.R.rr(s[0] + (s[1] - s[0]) * (a == null ? 0 : a), s[0] + (s[1] - s[0]) * (b == null ? 1 : b)); return lim ? Math.max(4, Math.min(v, r2(lim - 0.25))) : v; };
  P_.add = function (p){ p.x = r2(p.x + this.o[0]); p.y = r2(p.y + this.o[1]); p.z = r1(p.z || 0); p.l = r2(p.l); p.w = r2(p.w); p.h = r1(p.h); this.P.push(p); return p; };
  P_.box = function (x, y, l, w, n, o){
    o = o || {}; if (l < 3 || w < 3 || n < 1) return null;
    const z = o.z || 0, p = {t: 'box', x, y, z, l, w, h: this.hOf(n, z > 0.1), _n: n};
    if (o.flat != null ? o.flat : this.isFlat(l, w)){ p.roof = 'flat'; p.rail = o.rail != null ? o.rail : true; } else p.roof = 'pitched';
    return this.add(p);
  };
  P_.cyl = function (cx, cy, d, n){
    d = r2(d); return this.add({t: 'cyl', axis: 'z', x: cx - d / 2, y: cy - d / 2, z: 0, l: d, w: d, h: this.hOf(Math.max(1, n)), _n: n});
  };
  P_.sub = function (x, y, W, D, fn, H){
    const s = [this.W, this.D, this.H, this.o]; this.W = W; this.D = D; if (H) this.H = Math.min(this.H, H); this.o = [s[3][0] + x, s[3][1] + y]; fn(this);
    this.W = s[0]; this.D = s[1]; this.H = s[2]; this.o = s[3];
  };
  /* wing along axis x (ax 0) or y (ax 1); long ones are split into houses of different heights; o.cross = number of cross gables, o.out = how far they protrude */
  P_.range = function (ax, x, y, len, d, n, o){
    o = o || {}; const R = this.R, B = (u, v, l, w, k) => ax ? this.box(x + v, y + u, w, l, k) : this.box(x + u, y + v, l, w, k), out = [];
    const cut = o.one ? 1 : Math.max(1, Math.round(len / R.range(13, 24))), c = [0];
    for (let i = 1; i < cut; i++) c.push(r2(len * (i + R.range(-0.18, 0.18)) / cut));
    c.push(len);
    for (let i = 0; i < cut; i++){
      const l = c[i + 1] - c[i], k = cut === 1 ? n : clamp(n + R.pick(o.same ? [0] : [0, 0, -1, 1]), 1, this.maxN(l, d)), inn = cut > 1 && i % 2 && R.chance(0.35) ? 0.5 : 0;
      out.push(B(c[i], inn, l, d - inn, k));
    }
    const cr = o.cross == null ? (len > 14 && !this.isFlat(len, d) && R.chance(0.55) ? R.int(1, Math.max(1, Math.floor(len / 13))) : 0) : this.isFlat(len, d) ? 0 : o.cross;
    for (let i = 0; i < cr; i++){                                             // cross gable = a narrower house across the whole wing with its front out
      const w = r2(Math.min(d - 1, R.range(4.5, 6.5), len / cr - 2.5)); if (w < 4) break;
      const u = r2(len * (i + 0.5) / cr - w / 2), e = o.out == null ? 1 : o.out, host = out.find((b, j) => b && u >= c[j] - 0.1 && u + w <= c[j + 1] + 0.1);
      if (host) B(u, -e, w, d + e, host._n);
    }
    return out;
  };

  /* wing with the gable forward (ridge along y), from y to yEnd */
  function wingRange(m, x, y, w, yEnd, n){ return m.range(1, x, y, yEnd - y, w, n, {cross: 0, same: true, one: yEnd - y < 26}); }
  /* a house deeper than one wing = two ridges side by side */
  function dom2(m, x, y, l, w, n){
    const s = m.S.s[1] + 3; if (Math.min(l, w) <= s || m.S.flat >= 1) return m.box(x, y, l, w, n);
    const along = l > w, h = r2(Math.min(l, w) / 2), o = {cross: 0, same: true, one: true};
    m.range(along ? 0 : 1, x, y, Math.max(l, w), h, n, o);
    return m.range(along ? 0 : 1, along ? x : x + h, along ? y + h : y, Math.max(l, w), r2(Math.min(l, w) - h), n, o);
  }
  /* square tower with center cx and front y; head = sometimes a set-forward top floor */
  function tower(m, cx, y, a, n, head){
    a = r2(a); const x = r2(cx - a / 2), R = m.R; n = Math.min(n, m.maxN(a, a, m.S.n[1])); if (n < 2 || a < 3) return;
    const sus = Math.max(0, ...m.P.filter(p => p.t === 'box' && ov(p, {x: x + m.o[0] - 0.5, y: y + m.o[1] - 0.5, l: a + 1, w: a + 1}, 0.02)).map(p => p._n));   // head above the neighbors, otherwise it would take their roof
    if (head && n - 2 >= sus && n > 2 && a >= 4 && x >= 0.5 && y >= 0.5 && x + a <= m.W - 0.5 && y + a <= m.D - 0.5 && R.chance(0.45)){
      const b = m.box(x, y, a, a, n - 1, {flat: true, rail: false}); m.box(x - 0.5, y - 0.5, a + 1, a + 1, 1, {z: b.h});
    } else m.box(x, y, a, a, n);
  }

  /* ---------------- assemblies (numbers = templates: A1-A16 ref/hist_1, B1-B15 ref/hist_2) ---------------- */
  const A = {
    house(m){                                                                   // A1 town house
      const R = m.R, d = m.sp(0.3, 1, Math.min(m.W, m.D)), l = Math.min(m.W, r2(d * R.range(1.05, 1.9))), x = r2((m.W - l) / 2), y = r2((m.D - d) / 2), n = m.n(l, d, 0.6, 1);
      if (R.chance(m.S.jet) && n > 1 && l > 7 && d > 6.5){                    // overhanging upper floors
        const a = R.int(1, n - 1), b = m.box(x + 0.5, y + 0.5, l - 1, d - 1, a, {flat: true, rail: false}); m.box(x, y, l, d, n - a, {z: b.h});
      } else m.box(x, y, l, d, n);
    },
    lshape(m){                                                                   // A2
      const R = m.R, d = m.sp(0, 1, m.D * 0.6), e = m.sp(0, 1, m.W * 0.6), n = m.n(m.W, d), n2 = clamp(n - R.int(0, 1), 1, 9), left = R.chance(0.5);
      m.range(0, 0, m.D - d, m.W, d, n, {out: 0}); m.range(1, left ? 0 : m.W - e, 0, m.D - d / 2, e, n2, {out: 0});
      if (R.chance(m.S.cyl * 0.5)) m.cyl(left ? e + 1 : m.W - e - 1, m.D - d - 1, R.rr(3.5, 5), Math.min(n + 1, m.maxN(4, 4, 2)));
    },
    tshape(m){                                                                   // A5 cross gable
      const R = m.R, d = m.sp(0.2, 1, m.D * 0.62), e = m.sp(0, 0.7, m.W * 0.5), n = m.n(m.W, d), x = r2((m.W - e) * R.range(0.15, 0.85));
      m.range(0, 0, m.D - d, m.W, d, n, {cross: 0, same: true}); m.box(x, 0, e, m.D - d / 2, clamp(n + R.pick([0, 0, -1]), 1, 9));
    },
    ushape(m){                                                                  // A3, A10 manor with wings
      const R = m.R, d = m.sp(0.2, 1, m.D * 0.45), e = m.sp(0, 0.8, m.W * 0.3), n = m.n(m.W, d, 0.6, 1), n2 = clamp(n - R.int(0, 1), 1, 9), yE = m.D - d / 2, short = R.chance(0.25) ? r2(yE * 0.35) : 0; m.fill = true;
      m.range(0, 0, m.D - d, m.W, d, n, {out: 0, cross: 0}); wingRange(m, 0, 0, e, yE, n2); wingRange(m, m.W - e, short, e, yE, n2);
      if (m.W - 2 * e > 8 && R.chance(0.5)){ const w = R.rr(5, 6.5); m.box(r2((m.W - w) / 2), m.D - d - 1, w, d + 1, n); }
    },
    courtyard(m){ courtyard(m, {}); },                                                  // A4 closed courtyard with a passage
    fortress(m){ courtyard(m, {cornerTowers: true}); },                                     // A14 four corner towers
    palace(m){ courtyard(m, {flat: true, pav: true}); },                            // B7 flat roofs with pavilions
    inn(m){ courtyard(m, {gal: true, low: true}); },                          // B10 courtyard with galleries
    tenement(m){                                                               // A13 dva dvory
      const R = m.R, d = m.sp(0.1, 0.7, Math.min(m.W / 4, m.D / 3)), n = m.n(m.W, d, 0.75, 1), o = {out: 0, same: true}; m.fill = true;
      m.range(0, 0, 0, m.W, d, n, o); m.range(0, 0, m.D - d, m.W, d, n, o);
      wingRange(m, 0, d / 2, d, m.D - d / 2, n); wingRange(m, m.W - d, d / 2, d, m.D - d / 2, n); wingRange(m, r2((m.W - d) / 2), d / 2, d, m.D - d / 2, Math.max(1, n - R.int(0, 1)));
    },
    ridge(m){                                                                // B1 three or more wings
      const R = m.R, d = m.sp(0, 0.8, m.D * 0.4), k = m.W > 48 ? 4 : 3, e = m.sp(0, 0.6, m.W / (k + 1)), n = m.n(m.W, d, 0.6, 1); m.fill = true;
      m.range(0, 0, m.D - d, m.W, d, n, {out: 0, same: true, cross: 0});
      for (let i = 0; i < k; i++) wingRange(m, r2((m.W - e) * i / (k - 1)), i % 2 && R.chance(0.5) ? r2((m.D - d) * 0.3) : 0, e, m.D - d / 2, clamp(n - R.int(0, 1), 1, 9));
    },
    hshape(m){                                                                 // B2
      const R = m.R, e = m.sp(0.1, 0.9, m.W * 0.32), d = m.sp(0, 0.8, m.D * 0.5), n = m.n(e, m.D, 0.6, 1), y = r2((m.D - d) * R.range(0.35, 0.65)); m.fill = true;
      wingRange(m, 0, 0, e, m.D, n); wingRange(m, m.W - e, 0, e, m.D, clamp(n - R.int(0, 1), 1, 9)); m.box(e / 2, y, m.W - e, d, clamp(n - R.int(0, 1), 1, 9));
      if (R.chance(0.5)) tower(m, r2(m.W / 2), y, Math.min(6, d), n + R.int(1, 2));
    },
    cross(m){                                                                  // B3 cross with a tower
      const R = m.R, q = Math.min(m.W, m.D) * 0.42, e = m.sp(0.1, 0.9, q), d = m.sp(0.1, 0.9, q), cx = r2((m.W - e) / 2), cy = r2((m.D - d) / 2), a = r2(Math.min(d, e) - 1), n = m.pod(m.n(m.W, d, 0.5, 0.85), a);
      m.box(0, cy, m.W, d, n); m.box(cx, 0, e, m.D, n); tower(m, r2(m.W / 2), cy + r2((d - a) / 2), a, n + R.int(1, 3), true);
      for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (R.chance(0.45)){ const b = r2(Math.min(5, cx - 0.5, cy - 0.5)); if (b >= 3) m.box(sx ? cx + e : cx - b, sy ? cy + d : cy - b, b, b, Math.max(1, n - 1)); }
    },
    row(m){                                                                   // A6 row of houses with gables to the street
      const R = m.R, d = Math.min(m.D, r2(m.S.s[1] + R.range(1, 5))), y = r2((m.D - d) / 2); let x = 0, pn = 0;
      while (m.W - x > 4.5){
        let l = R.rr(Math.max(5, m.S.s[0] - 1), Math.min(m.S.s[1], d - 1)); if (m.W - x - l < 5) l = m.W - x > m.S.s[1] + 2 ? r2((m.W - x) / 2) : m.W - x;
        let n = m.n(l, d, 0.5, 1); if (n === pn) n = clamp(n + R.pick([-1, 1]), 1, m.maxN(l, d));
        pn = n; const s = R.rr(0, 1.5); m.box(x, y + s, l, d - s, n); x += l;
      }
    },
    terraces(m){ bunky(m, {step: true}); },                                     // A7, B12
    clump(m){ bunky(m, {}); },                                                // A15
    towerhouse(m){                                                               // A8 house with a corner round tower, B13
      const R = m.R, t = r2(clamp(Math.min(m.W, m.D) * 0.28, 4, 7)), d = m.sp(0.3, 1, m.D - t / 2), l = r2(Math.min(m.W - t / 2, d * R.range(1.3, 2.6))), n = m.n(l, d, 0.6, 0.95), y = m.D - d;
      m.box(t / 2, y, l, d, n); m.cyl(t / 2 + 0.5, Math.max(t / 2, y + 0.5), t, Math.min(n + R.int(1, 2), m.maxN(t, t, 3)));
      if (l + t / 2 < m.W - 4){ const w = r2(Math.min(m.W - l - t / 2, 8)); m.box(t / 2 + l, y + r2(d * 0.2), w, r2(d * 0.8), Math.max(1, n - R.int(1, 2))); }
      else if (y > 4){ const w = m.sp(0, 0.4, l * 0.45); m.box(r2(Math.min(t + l * 0.35, m.W - w)), 0, w, y + d / 2, Math.max(1, n - R.int(0, 1))); }
    },
    church(m){                                                                // A9 hall with a tower, side aisles and an apse
      const R = m.R, a = r2(clamp(m.D * 0.3, 4.5, 8)), d = m.sp(0.5, 1, m.D - 1), aisle = m.D - d >= 7 ? r2(clamp((m.D - d) / 2, 3.5, 5)) : 0, y = r2((m.D - d) / 2), ap = r2(d * 0.7), L = r2(Math.min(m.W, d * 4.5)), x0 = r2((m.W - L) / 2);
      const n = m.pod(m.n(L, d, 0.6, 0.9), a), hl = r2(L - a + 1 - ap / 2); m.box(x0 + a - 1, y, hl, d, n); tower(m, x0 + a / 2, y + r2((d - a) / 2), a, n + R.int(2, 3), true);
      if (aisle) for (const s of [0, 1]) if (!s || R.chance(0.8)) m.box(x0 + a + 1, s ? y + d : y - aisle, hl - 4, aisle, Math.max(1, n - 1));
      if (m.S.cyl > 0.2) m.cyl(x0 + L - ap / 2, y + d / 2, ap, Math.max(1, n - 1)); else m.box(x0 + L - ap / 2, y + r2((d - ap) / 2), ap / 2, ap, Math.max(1, n - 1));
    },
    annex(m){                                                                 // A11, B9 tower house with attached little houses
      const R = m.R, a = r2(clamp(Math.min(m.W, m.D) * R.range(0.32, 0.45), 5, m.S.s[1])), cx = r2((m.W - a) / 2), cy = r2((m.D - a) / 2), n = Math.max(2, m.maxN(a, a, R.int(0, 2))), T = Math.max(1, Math.round(n * 0.5));
      m.box(cx, cy, a, a, n);
      for (const s of [0, 1, 2, 3]){
        const q = r2(Math.min(s % 2 ? cx : cy, R.range(5, 9))), lim = s % 2 ? m.D : m.W, w = m.sp(0, 0.6, lim * 0.6), u = clamp(r2((s % 2 ? cy : cx) + R.range(-0.5, 0.5) * Math.max(0, w - 2)), 0, lim - w), k = R.int(1, T); if (q < 3 || (s && R.chance(0.15))) continue;
        if (s === 0) m.box(u, cy - q, w, q, k); else if (s === 2) m.box(u, cy + a, w, q, k); else if (s === 1) m.box(cx - q, u, q, w, k); else m.box(cx + a, u, q, w, k);
      }
    },
    bridge(m){                                                                  // A12 two houses with a bridge over an alley
      const R = m.R, g = r2(clamp(m.W * 0.2, 4.5, 8)), wl = r2((m.W - g) * R.range(0.4, 0.6)), d = Math.min(m.D, r2(Math.max(m.S.s[0] + 2, m.D * R.range(0.75, 1)))), n = Math.max(2, m.n(wl, d, 0.6, 1)), n2 = Math.max(2, m.n(wl, d, 0.6, 1)); m.fill = true;
      dom2(m, 0, 0, wl, d, n); dom2(m, wl + g, m.D - d, m.W - wl - g, d, n2);
      const lo = m.D - d, b = r2(clamp((d - lo) * 0.6, 3.5, g - 0.5)), y = r2(lo + Math.max(0, (d - lo - b) / 2)); m.box(wl, y, g, b, R.int(1, Math.min(2, Math.max(1, Math.min(n, n2) - 1))), {z: m.hOf(1)});
    },
    warehouses(m){                                                                // B6 dvojica warehouses
      const R = m.R, two = m.W >= 2 * m.S.s[0] + 4, g = two && R.chance(0.5) ? r2(clamp(m.W * 0.15, 4, 6)) : 0, w = two ? r2(Math.min((m.W - g - 0.5) / 2, m.S.s[1])) : Math.min(m.W, m.S.s[1]), n = m.n(w, m.D, 0.6, 1); m.fill = g > 0;
      wingRange(m, 0, 0, w, m.D, n); if (two) wingRange(m, w + g, R.rr(0, m.D * 0.2), w, m.D, clamp(n + R.pick([0, -1]), 1, 9));
      if (g && n > 2) m.box(w, r2(m.D * 0.5), g, Math.min(4, g), 1, {z: m.hOf(1), flat: true}); if (R.chance(0.5)) tower(m, w - 1.5, m.D - 5, 4.5, n + R.int(1, 2), true);
    },
    halls(m){                                                                 // B4 long hall with cross gables
      const R = m.R, d = m.sp(0.4, 1, m.D - 1), n = m.n(m.W, d, 0.6, 1), y = r2((m.D - d) / 2); m.range(0, 0, y, m.W, d, n, {same: true, cross: Math.max(2, Math.round(m.W / R.range(9, 13))), out: Math.min(1.5, y)});
      if (m.isFlat(m.W, d) && m.hOf(n) + m.S.f + 1 <= m.H) for (let x = 2; x < m.W - 6; x += 9) m.box(x, y + 1, 5, d - 2, 1, {z: m.hOf(n)});
      else if (R.chance(0.5)) tower(m, R.chance(0.5) ? 3 : m.W - 3, y, 5, n + R.int(1, 2), true);
    },
    cornerlot(m){                                                                 // B5 corner block
      const R = m.R, d = m.sp(0.2, 1, m.D * 0.6), e = m.sp(0.2, 1, m.W * 0.6), n = m.n(m.W, d, 0.7, 1), t = r2(clamp(d * 0.55, 4, 6));
      m.range(0, 0, 0, m.W, d, n, {out: 0}); m.range(1, 0, d / 2, m.D - d / 2, e, clamp(n - R.int(0, 1), 1, 9), {out: 0});
      if (R.chance(0.35 + m.S.cyl * 0.6)) m.cyl(t / 2, t / 2, t, Math.min(n + 1, m.maxN(t, t, 2))); else tower(m, 3, 0, 5.5, n + 1);
    },
    insula(m){                                                                // B8 tenement house with an added storey
      const R = m.R, l = Math.min(m.W, 34), d = Math.min(m.D, 26), x = r2((m.W - l) / 2), y = r2((m.D - d) / 2), n = Math.max(2, 1 + Math.floor((m.H - 1 - m.roofH(8, 8) - m.S.f0) / m.S.f)), b = m.box(x, y, l, d, clamp(n - 1, 1, m.S.n[0]), {flat: true}), s = R.rr(2, 3.5), z = b.h;
      if (z + m.S.f + m.roofH(8, 8) > m.H) return;
      if (l > 14 && d > 12){
        const k = R.int(1, 4); if (k === 1) m.box(x + s, y + s, l - 2 * s, d - 2 * s, 1, {z, flat: true});
        else for (const c of R.shuffle([[0, 0], [1, 0], [0, 1], [1, 1]]).slice(0, k)){ const a = Math.min(8, m.sp(0, 0.3, l * 0.4)), c2 = Math.min(8, m.sp(0, 0.2, d * 0.4)); m.box(c[0] ? x + l - a - 0.5 : x + 0.5, c[1] ? y + d - c2 - 0.5 : y + 0.5, a, c2, 1, {z}); }
      } else if (Math.min(l, d) > 9) m.box(x + 2, y + 2, r2(Math.min(8, l * 0.5)), r2(Math.min(8, d * 0.55)), 1, {z});
    },
    gate(m){                                                                 // B11 two towers with a gate
      const R = m.R, a = r2(clamp(m.W * 0.16, 5, 7.5)), g = r2(clamp(m.W * 0.14, 4.5, 7)), d = m.sp(0, 0.7, m.D), y = r2((m.D - d) / 2), n = Math.max(2, m.n(m.W, d, 0.4, 0.7)), x1 = r2((m.W - g) / 2 - a), nt = Math.max(n + 1, m.maxN(a, a, 2)), yv = clamp(y - 0.5, 0, Math.max(0, m.D - a)); m.fill = true;
      m.box(x1, yv, a, a, nt); m.box(x1 + a + g, yv, a, a, Math.max(n + 1, nt - R.int(0, 2))); m.box(x1 + a, yv + 0.5, g, Math.max(3.5, a - 1), Math.max(1, n - 1), {z: m.hOf(1), flat: true});
      if (x1 >= 4){ const u = x1 + 2 * a + g; m.range(0, 0, y, x1, d, n, {out: 0}); m.range(0, u, y, m.W - u, d, clamp(n - R.int(0, 1), 1, 9), {out: 0}); }
    },
    cloister(m){                                                               // B14 monastery: church + courtyard
      const d = r2(clamp(m.D * 0.34, 9, 18)); m.sub(0, 0, m.W, d, A.church); m.sub(0, d, m.W, m.D - d, q => courtyard(q, {low: true, gal: true, open: true}), m.hOf(3) + m.roofH(8, 8));
    },
    townhall(m){                                                               // B15 town hall with a clock tower
      const R = m.R, d = m.sp(0.4, 1, m.D - 1.5), c = r2(m.W * R.range(0.4, 0.55)), n = Math.max(2, m.pod(m.n(c, d, 0.6, 0.85), 5.5)), x = r2((m.W - c) / 2), y = m.D - d;
      m.box(x, y, c, d, n); m.box(0, y + 1, x, d - 1.5, Math.max(1, n - 1)); m.box(x + c, y + 1, m.W - x - c, d - 1.5, Math.max(1, n - 1)); tower(m, r2(m.W / 2), y - 1, r2(clamp(d * 0.6, 4.5, 6.5)), n + R.int(2, 3), true);
    },
    water(m){                                                                 // A16 warehouse and a round tower / tank
      const R = m.R, t = r2(clamp(m.W * 0.22, 4, 7)), d = m.sp(0.3, 1, m.D), l = r2(m.W - t - 1), n = m.n(l, d, 0.5, 1); m.range(0, 0, m.D - d, l, d, n, {out: 0}); m.cyl(l + 1 + t / 2, clamp(m.D - d / 2, t / 2, m.D - t / 2), t, n + 1);
      if (m.D - d > 4) m.box(r2(l * 0.15), m.D - d - 4, r2(l * 0.45), 4, 1);
    },
    quarter(m){                                                               // large wrap = several buildings around alleys
      const R = m.R, g = 5, X = deli(m.W, Math.max(1, Math.round(m.W / R.range(24, 36))), g, R), Y = deli(m.D, Math.max(1, Math.round(m.D / R.range(22, 32))), g, R); let last = ''; m.fill = true;
      for (const [y, d] of Y) for (const [x, w] of X){
        const H = m.H * R.range(0.55, 1), c = ARCH.filter(a => a.id !== 'quarter' && a.id !== 'cloister' && a.id !== last && fitsArch(a, w, d, H, m.st) && fitsMax(a, w, d)), a = c.length ? wpick(c, R) : BY.house; last = a.id; m.sub(x, y, w, d, A[a.id], H);
      }
    }
  };
  function deli(L, n, g, R){ const s = (L - g * (n - 1)) / n, out = []; let x = 0; for (let i = 0; i < n; i++){ const v = i < n - 1 ? r2(s * R.range(0.85, 1.15)) : r2(L - x); out.push([r2(x), v]); x += v + g; } return out; }
  function courtyard(m, o){
    const R = m.R, fl = m.flat; if (o.flat) m.flat = true;
    m.fill = true;
    const c = o.cornerTowers ? R.rr(1, 2) : 0, W = m.W - 2 * c, D = m.D - 2 * c, d = m.sp(0, 0.75, Math.min(W, D) * 0.3), nM = o.low ? Math.min(3, m.maxN(W, d)) : m.maxN(W, d) - (o.pav && m.maxN(W, d) > 2 ? 1 : 0), n = clamp(Math.round(nM * R.range(0.6, 1)), Math.min(2, nM), nM);
    const g = r2(clamp(W * 0.12, 4, 6)), gx = r2(clamp(W * R.range(0.3, 0.7) - g / 2, d + 1, W - d - g - 1)), q = {out: 0, same: true, cross: 0}, n2 = clamp(n - R.int(0, 1), 1, nM);
    m.sub(c, c, W, D, () => {
      if (!o.open){
        m.range(0, 0, 0, gx, d, n, q); m.range(0, gx + g, 0, W - gx - g, d, n, q);
        if (n > 1) m.box(gx, 0, g, d, n - 1, {z: m.hOf(1), flat: m.S.flat >= 1 || g >= d ? true : undefined});        // prejazd pod domom
      }
      m.range(0, 0, D - d, W, d, clamp(n + R.pick([0, 0, 1]), 1, nM), q); const y0 = o.open ? 0 : d / 2;
      wingRange(m, 0, y0, d, D - d / 2, n2); wingRange(m, W - d, y0, d, D - d / 2, n2);
      if (o.gal && n2 > 1 && D - 2 * d > 7 && W - 2 * d > 8) galleryRows(m, d, o.open ? 0 : d, W - 2 * d, D - (o.open ? d : 2 * d), n2);
    });
    if (o.cornerTowers){ const t = r2(clamp(d * 0.8, 4.5, 8)), k = Math.min(n + R.int(1, 2), m.maxN(t, t, 2)); for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (m.S.cyl > 0.2) m.cyl(x ? m.W - t / 2 : t / 2, y ? m.D - t / 2 : t / 2, t, k); else m.box(x ? m.W - t : 0, y ? m.D - t : 0, t, t, k); }
    if (o.pav){ const z = m.hOf(n), a = r2(Math.min(d - 1, 6)); m.flat = fl; if (a >= 3.5 && z + m.S.f + m.roofH(a, a) <= m.H) for (const x of [0, 1]) if (R.chance(0.85)) m.box(x ? m.W - a - 0.5 : 0.5, 0.5, a, a, 1, {z}); }
    m.flat = fl;
  }
  /* galleries in the courtyard: platform at the left, rear and right wing + stairs */
  function galleryRows(m, x, y, l, w, n){
    const R = m.R, g = 2, left = R.chance(0.8), right = R.chance(0.6), plat = (a, b, z, c, e) => m.add({t: 'plat', x: a, y: b, z, l: c, w: e, h: PT, legs: true, rail: true});
    for (let k = 1; k < Math.min(n, 3); k++){ const z = r1(m.hOf(k) - PT); plat(x, y + w - g, z, l, g); if (left) plat(x, y + 1, z, g, w - g - 1); if (right) plat(x + l - g, y + 1, z, g, w - g - 1); }
    const h = m.hOf(1), run = r2(h * 1.15); if (l - 2 * g > run + 1 && w > g + 3) m.add({t: 'stair', x: x + g + 0.5, y: y + w - g - 1.5, z: 0, l: run, w: 1.5, h, dir: 0});
  }
  /* grid of little houses of different heights; step = flat roofs, height drops toward the front (terraces) */
  function bunky(m, o){
    const R = m.R, cx = clamp(Math.round(m.W / R.range(7.5, 10.5)), 2, 7), cy = clamp(Math.round(m.D / R.range(7.5, 10.5)), 2, 6), X = [0], Y = [0], G = [], was = m.flat; if (o.step) m.flat = true;
    for (let i = 1; i < cx; i++) X.push(r2(m.W * (i + R.range(-0.2, 0.2)) / cx));
    for (let i = 1; i < cy; i++) Y.push(r2(m.D * (i + R.range(-0.2, 0.2)) / cy));
    X.push(m.W); Y.push(m.D); const px = R.range(0.25, 0.75), py = R.range(0.55, 1);
    for (let j = 0; j < cy; j++){
      G.push([]); for (let i = 0; i < cx; i++){
        const l = X[i + 1] - X[i], w = Y[j + 1] - Y[j], top = m.maxN(l, w, o.step ? 1 : 0), u = (X[i] + l / 2) / m.W - px, v = (Y[j] + w / 2) / m.D - py, q = 1 - Math.min(1, Math.hypot(u, v) * (o.step ? 1.35 : 0.9)), edge = i === 0 || j === 0 || i === cx - 1 || j === cy - 1;
        let n = Math.round(top * q * (o.step ? 1 : R.range(0.55, 1.1)) + R.range(-0.3, 0.3)); if (edge && R.chance(o.step ? 0.12 : 0.3)) n = 0;
        n = clamp(n, edge ? 0 : 1, top); if (!n){ G[j].push(null); continue; }
        const a = !o.step && R.chance(0.35) ? R.rr(0, 1.5) : 0, b = !o.step && R.chance(0.35) ? R.rr(0, 1.5) : 0; G[j].push(m.box(X[i] + a, Y[j], l - a, w - b, n));
      }
    }
    if (o.step) for (let j = 0; j < cy; j++) for (let i = 0; i + 1 < cx; i++){ // stairs from a roof to the roof of a taller neighbor
      const b = G[j][i], s = G[j][i + 1]; if (!b || !s || !R.chance(0.6)) continue;
      const h = r1(s.h - b.h), run = r2(h * 1.1); if (h > 2.5 && h < 3.6 && b.w > run + 1.2 && b.l > 4) m.add({t: 'stair', x: b.x - m.o[0] + b.l - 1.5, y: b.y - m.o[1] + 0.5, z: b.h, l: 1.5, w: run, h, dir: 1});
    }
    if (!m.P.length) m.box(0, 0, Math.min(m.W, 8), Math.min(m.D, 8), 1);
    m.flat = was;
  }

  /* ---------------- mass add-ons: annexes, balconies, galleries, upper structure ---------------- */
  const ov = (a, b, e) => a.x < b.x + b.l - e && a.x + a.l > b.x + e && a.y < b.y + b.w - e && a.y + a.w > b.y + e;
  const ovz = (a, b) => a.z < b.z + b.h - 0.05 && a.z + a.h > b.z + 0.05;
  const isFreeSpot = (m, q) => q.x >= -EPS && q.y >= -EPS && q.x + q.l <= m.W + EPS && q.y + q.w <= m.D + EPS && !m.P.some(p => ov(q, p, 0.02) && ovz(q, p));
  function sub_kind(b, f, u, l, d){
    return f === 'ym' ? {x: b.x + u, y: b.y - d, l, w: d} : f === 'yp' ? {x: b.x + u, y: b.y + b.w, l, w: d} : f === 'xm' ? {x: b.x - d, y: b.y + u, l: d, w: l} : {x: b.x + b.l, y: b.y + u, l: d, w: l};
  }
  function accessories(m){
    const R = m.R, area = m.W * m.D, B = R.shuffle(m.P.filter(p => p.t === 'box' && p.z < 0.1 && Math.min(p.l, p.w) >= 5)); let na = R.int(0, Math.min(4, 1 + Math.floor(area / 500))), nb = R.int(0, Math.min(6, 1 + Math.floor(area / 300)));
    for (const b of B) for (const [f, L] of R.shuffle([['ym', b.l], ['yp', b.l], ['xm', b.w], ['xp', b.w]])){
      if (na > 0 && L >= 6 && b._n > 1){ const l = R.rr(4, Math.min(9, L - 1)), d = R.rr(3, 4.5), q = Object.assign(sub_kind(b, f, R.rr(0.5, L - l - 0.5), l, d), {z: 0, h: m.hOf(1)}); if (isFreeSpot(m, q)){ m.box(q.x, q.y, q.l, q.w, 1); na--; continue; } }
      if (nb > 0 && b._n > 1 && L >= 5 && R.chance(0.5 + m.S.gal * 0.5)){
        const k = R.int(1, b._n - 1), dl = R.chance(m.S.gal), l = dl ? r2(L - 1) : R.rr(2.5, Math.min(5, L - 1)), d = dl ? 2 : 1.5, q = Object.assign(sub_kind(b, f, r2((L - l) / 2), l, d), {z: r1(m.hOf(k) - PT), h: PT + 2.4});
        if (isFreeSpot(m, q)){ m.add({t: 'plat', x: q.x, y: q.y, z: q.z, l: q.l, w: q.w, h: PT, legs: true, rail: true}); nb--; }
      }
    }
    for (const b of B) if (b.roof === 'flat' && Math.min(b.l, b.w) >= 8 && R.chance(0.4)){      // rooftop extension on a flat roof
      const l = Math.min(8, R.rr(4, b.l * 0.5)), w = Math.min(8, R.rr(4, b.w * 0.6)), q = {x: b.x + R.rr(0.5, b.l - l - 0.5), y: b.y + R.rr(0.5, b.w - w - 0.5), z: b.h, l, w, h: m.S.f};
      if (q.z + q.h + m.roofH(l, w) <= m.H && isFreeSpot(m, q)) m.box(q.x, q.y, l, w, 1, {z: b.h});
    }
  }

  /* ---------------- list: id, name, in English, smallest wrap W x D x H, weight, only for styles ---------------- */
  const ARCH = [
    ['house', 'Townhouse', 'Mestský dom', 8, 7, 8, 1],
    ['lshape', 'L-shape', 'Tvar L', 14, 14, 8, 1.2],
    ['tshape', 'T-shape with a cross gable', 'Priečny štít (T)', 14, 13, 8, 1.2],
    ['ushape', 'U-shape with a courtyard', 'Tvar U s nádvorím', 24, 18, 8, 1.2],
    ['hshape', 'H-shape', 'Tvar H', 24, 18, 10, 1],
    ['ridge', 'Comb with three wings', 'Hrebeň troch krídel', 34, 20, 10, 1],
    ['cross', 'Cross with a central tower', 'Kríž s vežou', 20, 20, 14, 1],
    ['courtyard', 'Closed courtyard with a gate', 'Uzavretý dvor s prejazdom', 26, 24, 10, 1.2],
    ['tenement', 'Block with two courtyards', 'Blok s dvoma dvormi', 38, 24, 12, 1],
    ['row', 'Row of houses', 'Rad domov', 16, 10, 9, 1.2],
    ['cornerlot', 'Corner block', 'Nárožný blok', 20, 18, 12, 1.2],
    ['halls', 'Hall with cross gables', 'Sieň s priečnymi štítmi', 22, 9, 10, 1],
    ['terraces', 'Stepped terraces', 'Stupňovité terasy', 16, 14, 9, 1],
    ['clump', 'House cluster', 'Zhluk domčekov', 18, 16, 9, 1],
    ['towerhouse', 'House with a round tower', 'Dom s okrúhlou vežou', 13, 11, 12, 1.1],
    ['annex', 'Tower house with annexes', 'Vežový dom s prístavkami', 14, 14, 12, 1.1],
    ['church', 'Hall with a bell tower', 'Sieň s vežou (kostol)', 20, 10, 14, 1],
    ['townhall', 'Town hall with a clock tower', 'Radnica s vežou', 20, 10, 16, 1.1],
    ['cloister', 'Monastery', 'Kláštor', 32, 34, 16, 0.9],
    ['fortress', 'Fort with four towers', 'Pevnosť so štyrmi vežami', 28, 26, 14, 1],
    ['gate', 'Twin towers with a gate', 'Dve veže s bránou', 22, 8, 14, 0.9],
    ['palace', 'Palace with roof pavilions', 'Palác s pavilónmi', 28, 24, 12, 0.9, [21, 22, 23, 24]],
    ['insula', 'Apartment block with a penthouse', 'Nájomný dom s nadstavbou', 14, 12, 12, 0.9],
    ['inn', 'Courtyard inn with galleries', 'Hostinec s pavlačami', 26, 24, 10, 1],
    ['warehouses', 'Pair of warehouses', 'Dvojica skladov', 11, 14, 10, 0.9],
    ['bridge', 'Two houses with a bridge', 'Dva domy s mostom', 20, 9, 12, 1],
    ['water', 'Warehouse with a round tower', 'Sklad s okrúhlou vežou', 16, 8, 9, 0.9, [21, 23]],
    ['quarter', 'Quarter with lanes', 'Štvrť s uličkami', 46, 30, 9, 3]
  ].map(a => ({id: a[0], name: a[1], name_sk: a[2], minW: a[3], minD: a[4], minH: a[5], w: a[6], only: a[7]}));
  /* largest wrap for a random pick [longer, shorter side] - a larger wrap would not be filled by these types (can always be picked manually) */
  const MAXO = {house: [24, 17], towerhouse: [32, 24], annex: [32, 30], insula: [40, 32], church: [52, 28], gate: [70, 22], townhall: [60, 24], row: [120, 24], halls: [120, 22], water: [60, 24], cross: [46, 46], warehouses: [34, 120], bridge: [60, 34]};
  const fitsMax = (a, W, D) => { const q = MAXO[a.id], A1 = Math.max(W, D), B1 = Math.min(W, D); return !q || (Math.min(A1, q[0]) * Math.min(B1, Math.min(q[0], q[1])) >= A1 * B1 * 0.8); };
  const BY = {}; ARCH.forEach(a => { BY[a.id] = a; });
  function wpick(l, R){ let s = 0; for (const a of l) s += a.w; let r = R.f() * s; for (const a of l){ r -= a.w; if (r < 0) return a; } return l[l.length - 1]; }
  const fitsArch = (a, W, D, H, st) => W >= a.minW && D >= a.minD && H >= a.minH && !(a.only && !a.only.includes(st));

  /* ---------------- check: fits in the wrap, has something to stand on, platforms and stairs do not pass through a wall ---------------- */
  function check_layout(P, W, D, H, S){
    const E = [];
    for (const p of P){
      if (p.x < -EPS || p.y < -EPS || p.x + p.l > W + EPS || p.y + p.w > D + EPS) E.push('outside wrap ' + p.id);
      const top = p.z + p.h + (p.t === 'box' && p.roof === 'pitched' ? Math.min(S.rmax, Math.min(p.l, p.w) / 2 * S.k) : 0); if (top > H + 0.6 && p.t === 'box') E.push('height ' + p.id);
      if (p.t === 'box' && p.z > 0.1){                                        // support: surface on the tops under it or the walls of two neighbors (bridge)
        let a = 0, t = 0; for (const q of P) if (q !== p && q.t === 'box'){
          const ox = Math.min(p.x + p.l, q.x + q.l) - Math.max(p.x, q.x), oy = Math.min(p.y + p.w, q.y + q.w) - Math.max(p.y, q.y);
          if (Math.abs(q.z + q.h - p.z) < 0.35 && ox > 0 && oy > 0) a += ox * oy; else if (q.z < p.z && q.z + q.h > p.z + 1 && ox > -0.05 && oy > -0.05 && Math.max(ox, oy) > 2) t++;
        }
        if (a < p.l * p.w * 0.4 && t < 2) E.push('hangs ' + p.id);
      }
      if (p.t === 'plat' || p.t === 'stair') for (const q of P) if (q.t === 'box' && ov(p, q, 0.05) && p.z + 0.2 < q.z + q.h && p.z + p.h > q.z + 0.1) E.push(p.t + ' in wall ' + p.id);
    }
    return E;
  }
  function composeArch(a, W, D, H, st, rs){
    const R = Rng(rs), m = new M(W, D, H, st, R); m.flat = R.chance(ST[st].flat) ? true : null;
    const f0 = fitsArch(a, W, D, H, st), f1 = fitsArch(a, D, W, H, st), rot = !f0 && f1 ? true : f0 && !f1 ? false : R.chance(D > W * 1.3 ? 0.9 : W > D * 1.3 ? 0.1 : 0.4); if (rot){ m.W = D; m.D = W; }
    A[a.id](m); accessories(m);
    const P = m.P, W0 = m.W;
    if (R.chance(0.5)) for (const p of P){ p.x = r2(W0 - p.x - p.l); if (p.t === 'stair') p.dir = {0: 2, 2: 0, 1: 1, 3: 3}[p.dir]; }
    if (rot) for (const p of P){ [p.x, p.y] = [p.y, p.x]; [p.l, p.w] = [p.w, p.l]; if (p.t === 'stair') p.dir = {0: 1, 1: 0, 2: 3, 3: 2}[p.dir]; }
    P.forEach((p, i) => { p.id = 'h' + (rs >>> 0).toString(36) + '_' + i; });
    return {P, m, a, E: check_layout(P, W, D, H, ST[st])};
  }
  /* W, D, H in meters, style 20-24 | 'hist' (random historical), archetype id | 'auto' */
  function generate(opts){
    const t0 = Date.now(), W = r2(clamp(+opts.W || 24, 8, 120)), D = r2(clamp(+opts.D || 18, 7, 120)), H = clamp(+opts.H || 16, 7, 100), seed = (+opts.seed || 0) >>> 0;
    const st = ST[opts.style] ? +opts.style : Rng(hash2(seed, 7)).pick([20, 21, 22, 23, 24]), want = opts.archetype && opts.archetype !== 'auto' ? BY[opts.archetype] : null, warn = [];
    const fitsEither = q => fitsArch(q, W, D, H, st) || fitsArch(q, D, W, H, st), c = ARCH.filter(q => fitsEither(q) && fitsMax(q, W, D)), ok = want && fitsEither(want); if (want && !ok) warn.push('type ' + want.id + ' did not fit - substitute');
    let best = null, tries = 0;
    for (let i = 0; i < 14; i++){
      const R = Rng(hash2(seed, 100 + i)), a = ok ? want : fitsEither(BY.quarter) && W * D > 2600 && R.chance(0.6) ? BY.quarter : c.length ? wpick(c, R) : BY.house, z = composeArch(a, W, D, H, st, hash2(seed, 500 + i));
      tries++; if (z.P.length && (!best || z.E.length < best.E.length)) best = z;
      if (best && !best.E.length) break;
    }
    const pieces = (best ? best.P : []).map(p => {
      const q = {id: p.id, t: p.t, l: p.l, w: p.w, h: p.h};
      if (p.t === 'box') Object.assign(q, {rail: !!p.rail, top: 'grey', turn: false, marks: [], roof: p.roof});
      if (p.t === 'cyl') Object.assign(q, {axis: 'z', rail: false});
      if (p.t === 'plat') Object.assign(q, {legs: true, rail: true});
      if (p.t === 'stair') q.dir = p.dir;
      return Object.assign(q, {x: p.x, y: p.y, z: p.z});
    });
    return {pieces, look: {stPl: st, walkFill: !!(best && best.m.fill)}, info: {archetype: best ? best.a.id : null, seed, W, D, H, style: st, hist: true, tries, ms: Date.now() - t0, warn, errors: best ? best.E : ['empty']},
      report: {ok: !!best && !best.E.length, hist: true, collisions: best ? best.E : []}};
  }
  function toDoc(res, name){
    return Object.assign({v: 1, name: name || 'Random ' + res.info.archetype + ' ' + res.info.seed, units: 'm', grid: 1, size: 40, axes: 'x right, y forward, z up; x,y,z = corner of the part with the smallest coordinates', count: res.pieces.length}, res.look,
      {pieces: res.pieces, updated: new Date().toISOString()});
  }
  return {generate, toDoc, styles: Object.keys(ST).map(k => ({id: +k, name: ST[k].name})), archetypes: ARCH.map(a => ({id: a.id, name: a.name, name_sk: a.name_sk, minW: a.minW, minD: a.minD, minH: a.minH, only: a.only})),
    version: '2026-12-19-hist1', _internal: {ST, A, composeArch, check_layout}};
});
