/* bgrand.js - randomizer of brutalist buildings for the composer (BuildGen), Core + Repair phase, 14. 12. 2026 (details in NOTES.md).
   UMD: Node (require) and browser (window.BGRand, needs window.BGAcc from bgacc.js). No dependencies, ES2019, no Math.random.

   BGRand.generate({W, D, H, seed, style: 'mix'|0|2|4|5, archetype: 'auto'|'<id>', density: 0..1, shell: 'auto'|'on'|'off'})
     shell (14. 12. 2026, shell - encapsulated buildings): 'auto' = about 3/4 of buildings get a shell (14. 12. evening; before about half) (core with windows in a metal shell of a different
     style, triangles, wedges), 'on' = always (if it fits), 'off' = as before. Archetype p_* / 'cover' = always a shell.
     -> {pieces, look, info: {archetype, seed, tries, ms, ...}, report (= bgacc.report)}
   BGRand.archetypes -> [{id, name, minW, minD, minH}]
   BGRand.toDoc(res, name) -> full building document (like the samples in BuildGen/buildings)

   Procedure of one attempt (sub-seed = hash(seed, attempt)):
   1. mass archetype (13 kinds + podium as a base under any upper archetype), random proportions, rotation / mirroring;
      boxes on a 4.5 m storey grid, sharp / rounded edges; subdivision and enrichment of masses; lower bevels on cantilevered boxes (the bottom storey cancels them).
   2. circulation - solver: list of needs (every storey of every box as in bgacc.floorAccess, every uncovered roof);
      one by one (from the lowest) it looks for candidates - stair tower along a wall (double / single, also on a roof, landings are
      extended to a set-back wall or across a gap to the opposite box), perpendicular tower, gallery from a reachable surface, arm
      roof -> roof, walkway - each with an exact collision check, and picks the one that serves the most needs.
   3. look: upper bevels only on sides without circulation, style mix by mass groups, windows, panels, colors, hologram, document keys.
   4. bgacc.report + strictCheck (C++ converter rules); the first attempt with both ok wins (max 12 attempts + 6 attempts of a simple
      block as a fallback), otherwise the best one is returned. */
(function (root, factory){
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./bgacc.js'));
  else root.BGRand = factory(root.BGAcc);
})(typeof self !== 'undefined' ? self : this, function (BGAcc){
  'use strict';
  /* shell fix 14. 12. (load check): the new bgrand.js needs the new bgacc.js (cluster rule) - with an old copy (partial deployment,
     browser cache) a clear error at load time, not a "TypeError" on every generate */
  if (!BGAcc || typeof BGAcc.levelComps !== 'function' || typeof BGAcc.clusters !== 'function' || typeof BGAcc.isTriV !== 'function')
    throw new Error('bgacc.js is old or missing - deploy both copies together (bgacc.js and bgrand.js)');
  const FH = 4.5, EPS = 1e-6, PT = 0.3;
  /* C++ tries 12 random door positions - free share of the range (0.45 -> chance that all 12 miss, 0.08 %; before 0.2 -> 6.9 %) */
  const DOOR_FREE = 0.45;
  const r2 = v => Math.round(v * 2) / 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const now = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

  /* ---------------- PRNG (mulberry32) ---------------- */
  function mulberry32(a){
    return function (){ a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function hash2(a, b){
    let h = (a ^ 0x9e3779b9) >>> 0; h = Math.imul(h ^ (b * 0x27d4eb2d + 0x165667b1), 0x85ebca6b) >>> 0;
    h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16; return h >>> 0;
  }
  function normSeed(s){
    /* integer 0 ... 2^32 - 1 stays as is (part ids 'r' + seed in base36); negative, decimal, larger numbers and strings are hashed whole (including the sign and
       the decimal part) so that different seeds do not give the same building */
    if (typeof s === 'number' && Number.isInteger(s) && s >= 0 && s < 4294967296) return s >>> 0;
    const str = (typeof s === 'number' ? 'n' : 's') + String(s == null ? 1 : s); let h = 2166136261;
    for (let i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function Rng(seed){
    const f = mulberry32(seed);
    const R = {
      f,
      range: (a, b) => a + (b - a) * f(),
      /* random number on a 0.5 grid in [a, b] */
      rr: (a, b) => { const lo = Math.ceil(a * 2 - EPS) / 2, hi = Math.floor(b * 2 + EPS) / 2; if (hi <= lo) return lo; return lo + 0.5 * Math.floor(f() * ((hi - lo) * 2 + 1)); },
      int: (a, b) => b <= a ? a : a + Math.floor((b - a + 1) * f()),
      pick: arr => arr[Math.floor(arr.length * f())],
      chance: p => f() < p,
      wpick: (items, w) => { let s = 0; for (const x of w) s += x; let r = f() * s; for (let i = 0; i < items.length; i++){ r -= w[i]; if (r < 0) return items[i]; } return items[items.length - 1]; },
      shuffle: arr => { for (let i = arr.length - 1; i > 0; i--){ const j = Math.floor(f() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; } return arr; }
    };
    return R;
  }
  function sampleRange(a, b, maxN, R){
    const lo = Math.ceil(a * 2 - EPS) / 2, hi = Math.floor(b * 2 + EPS) / 2;
    if (hi < lo - EPS) return [];
    const n = Math.round((hi - lo) * 2) + 1, out = [];
    if (n <= maxN){ for (let i = 0; i < n; i++) out.push(lo + i * 0.5); return out; }
    const off = R.f();
    for (let i = 0; i < maxN; i++) out.push(lo + 0.5 * Math.round((i + off) / maxN * (n - 1)));
    out[0] = lo; out[maxN - 1] = hi;
    return Array.from(new Set(out));
  }

  /* ---------------- geometria ---------------- */
  const top = b => b.z + b.h;
  const aabb = p => [p.x, p.y, p.z, p.x + p.l, p.y + p.w, p.z + (p.t === 'plat' ? PT : p.h)];
  const ovl = (a, b, e) => a[0] < b[3] - e && a[3] > b[0] + e && a[1] < b[4] - e && a[4] > b[1] + e && a[2] < b[5] - e && a[5] > b[2] + e;
  const ovxy = (a, b, e) => a[0] < b[3] - e && a[3] > b[0] + e && a[1] < b[4] - e && a[4] > b[1] + e;
  const headBox = p => [p.x + 0.05, p.y + 0.05, p.z + 0.2, p.x + p.l - 0.05, p.y + p.w - 0.05, p.z + p.h + 2.1];
  const rectOf = p => [p.x, p.y, p.x + p.l, p.y + p.w];

  function wallsOf(b){
    return [
      {f: 'xm', ax: 'x', at: b.x, out: -1, s0: b.y, s1: b.y + b.w, b},
      {f: 'xp', ax: 'x', at: b.x + b.l, out: 1, s0: b.y, s1: b.y + b.w, b},
      {f: 'ym', ax: 'y', at: b.y, out: -1, s0: b.x, s1: b.x + b.l, b},
      {f: 'yp', ax: 'y', at: b.y + b.w, out: 1, s0: b.x, s1: b.x + b.l, b}];
  }
  /* wall frame: u = along the wall, v = out from the wall (0 = wall plane) */
  function frame(f, at){
    const alongX = f === 'ym' || f === 'yp';
    const rect = {
      yp: (u0, u1, v0, v1) => ({x: u0, y: at + v0, l: u1 - u0, w: v1 - v0}),
      ym: (u0, u1, v0, v1) => ({x: u0, y: at - v1, l: u1 - u0, w: v1 - v0}),
      xp: (u0, u1, v0, v1) => ({x: at + v0, y: u0, l: v1 - v0, w: u1 - u0}),
      xm: (u0, u1, v0, v1) => ({x: at - v1, y: u0, l: v1 - v0, w: u1 - u0})}[f];
    const uv = r => { // r = [x0, y0, x1, y1] -> [u0, u1, v0, v1]
      switch (f){
        case 'yp': return [r[0], r[2], r[1] - at, r[3] - at];
        case 'ym': return [r[0], r[2], at - r[3], at - r[1]];
        case 'xp': return [r[1], r[3], r[0] - at, r[2] - at];
        default: return [r[1], r[3], at - r[2], at - r[0]];
      }
    };
    const pt = (u, v) => ({yp: [u, at + v], ym: [u, at - v], xp: [at + v, u], xm: [at - v, u]}[f]);
    return {f, at, rect, uv, pt,
      dirU: s => alongX ? (s > 0 ? 0 : 2) : (s > 0 ? 1 : 3),
      dirV: s => ({yp: s > 0 ? 1 : 3, ym: s > 0 ? 3 : 1, xp: s > 0 ? 0 : 2, xm: s > 0 ? 2 : 0})[f]};
  }
  const mkStair = (q, z, dir) => ({t: 'stair', l: q.l, w: q.w, h: FH, dir, x: q.x, y: q.y, z});
  const mkPlat = (q, F) => ({t: 'plat', l: q.l, w: q.w, h: PT, legs: true, rail: true, x: q.x, y: q.y, z: Math.round((F - PT) * 100) / 100});
  function surfOf(p){
    if (p.t === 'plat') return [{z: p.z + PT, r: rectOf(p), dr: p._dr}];   // dr = part of the landing where C++ may put a door (without an arm in the 0.9 m strip)
    const e = BGAcc.stairEnds(p); return [{z: p.z, r: e.b, end: true}, {z: p.z + p.h, r: e.t, end: true}];
  }
  /* door condition like bgacc.floorAccess / C++ updoors (corner margin m = edge radius + 0.5; sharp edges 0.5).
     Military walls (W.posts = intermediate posts C++ cposts): door >= 1.3 m from a post (occ u +- 0.3, door u +- 1.0) - free space must remain
     in the door range [e0 + 0.7; e1 - 0.7] */
  function doorOK(r, W){
    const m = W.m != null ? W.m : 0.5; let reachD, near, e0, e1;
    if (W.ax === 'x'){
      reachD = W.out > 0 ? r[2] - W.at : W.at - r[0]; near = W.out > 0 ? r[0] - W.at : W.at - r[2];
      e1 = Math.min(r[3], W.s1 - m); e0 = Math.max(r[1], W.s0 + m);
    } else {
      reachD = W.out > 0 ? r[3] - W.at : W.at - r[1]; near = W.out > 0 ? r[1] - W.at : W.at - r[3];
      e1 = Math.min(r[2], W.s1 - m); e0 = Math.max(r[0], W.s0 + m);
    }
    if (!(reachD >= 1.2 && near <= 0.3 && e1 - e0 >= 1.6)) return false;
    /* shell: W.bans = wall sections occupied by a neighbor in the 0.9 m strip (merged core, rib, wedge) +- 1 m - like strictCheck / C++ occ */
    if (W.bans) return freeLen(e0 + 0.7, e1 - 0.7, W.bans.concat((W.posts || []).map(u => [u - 1.3, u + 1.3]))) >= Math.max(0.2, DOOR_FREE * (e1 - e0 - 1.4));
    if (W.posts && W.posts.length) return freeLen(e0 + 0.7, e1 - 0.7, W.posts.map(u => [u - 1.3, u + 1.3])) >= Math.max(0.25, DOOR_FREE * (e1 - e0 - 1.4));
    return true;
  }
  /* length of the interval [a, b] without forbidden intervals */
  function freeLen(a, b, bans){
    if (b < a - EPS) return 0; let segs = [[a, b]];
    for (const [c, d] of bans){ const ns = []; for (const [s0, s1] of segs){ if (d <= s0 || c >= s1){ ns.push([s0, s1]); continue; } if (c > s0) ns.push([s0, c]); if (d < s1) ns.push([d, s1]); } segs = ns; }
    let t = 0; for (const [s0, s1] of segs) t += s1 - s0; return t + (b - a < 1e-9 && segs.length ? 0.25 : 0);
  }
  /* C++ Conv::cposts (Military, stPl 2): intermediate posts along walls {xm, xp, ym, yp: [u]} */
  function cposts(p){
    const t = 17, o = 7, a = Math.max(p.l, p.w) * 100, b = Math.min(p.l, p.w) * 100;
    const ps = (L0, L1) => { const out = [], n = Math.floor((L1 - L0) / 600); if (n && (L1 - L0) / (n + 1) > 300) for (let i = 1; i < n + 1; i++) out.push(L0 + (L1 - L0) * i / (n + 1)); return out; };
    const ly = ps(-a / 2 - o + t, a / 2 + o - t), lx = ps(-o + t, b + o - t);
    if (p.l >= p.w){ const cx = p.x + p.l / 2, L = ly.map(q => cx + q / 100), S = lx.map(q => p.y + p.w - q / 100); return {yp: L, ym: L, xm: S, xp: S}; }
    const cy = p.y + p.w / 2, L = ly.map(q => cy + q / 100), S = lx.map(q => p.x + q / 100); return {xm: L, xp: L, yp: S, ym: S};
  }
  /* radius of the rounded edge (as bgacc / C++): sharp 0 */
  const isSharp = b => 'edge' in b ? b.edge === 'sharp' : (b.role != null ? !b.edgeRound : false);   // inner box (role) / document part
  const edgeR = b => isSharp(b) ? 0 : (Math.min(b.l, b.w) >= 16 ? 1.2 : Math.min(b.l, b.w) >= 8 ? 0.8 : 0.4);

  /* =====================================================================================================
     MASSES - archetypes (local frame: front side y = 0, in front of it a strip FM = 6 m for stair towers)
     ===================================================================================================== */
  function Massing(W, D, H, R, dens){
    this.W = W; this.D = D; this.H = H; this.R = R; this.dens = dens;
    this.boxes = []; this.tris = []; this.fr = {ox: 0, oy: 0, oz: 0, W, D, H}; this.FM = 6; this.stack = [];
    this.hint = {faces: {ym: 0.5}};
  }
  Massing.prototype.NL = function (){ return Math.floor((this.fr.H + EPS) / FH); };
  /* scale of dimensions with a large envelope (archetype dimension ceilings grow with the envelope, look check: large envelope = narrow object in a corner) */
  Massing.prototype.S = function (){ return clamp(Math.min(this.fr.W, this.fr.D) / 40, 1, 1.8); };
  Massing.prototype.push = function (fr, FM){ this.stack.push([this.fr, this.FM]); this.fr = fr; this.FM = FM; };
  Massing.prototype.pop = function (){ const s = this.stack.pop(); this.fr = s[0]; this.FM = s[1]; };
  Massing.prototype.box = function (x, y, z, l, w, h, role){
    const f = this.fr;
    x = r2(x); y = r2(y); z = r2(z); l = r2(l); w = r2(w); h = Math.round(h / FH) * FH;
    if (x < 0){ l += x; x = 0; } if (y < 0){ w += y; y = 0; }
    if (x + l > f.W) l = r2(f.W - x); if (y + w > f.D) w = r2(f.D - y);
    if (z + h > f.H + EPS) h = Math.floor((f.H - z) / FH + EPS) * FH;
    if (l < 4 || w < 4 || h < FH - EPS || z < -EPS) return null;
    const b = {t: 'box', x: f.ox + x, y: f.oy + y, z: f.oz + z, l, w, h, role};
    const A = aabb(b);
    for (const q of this.boxes) if (ovl(A, aabb(q), 0.05)) return null;
    for (const q of this.tris) if (ovl(A, aabb(q), 0.05)) return null;
    this.boxes.push(b);
    /* fix 14. 12. (load check): archetypes compute in a local frame (under the podium ox / oy / oz != 0), so we return a local view -
       otherwise top(B) / B.x of the returned box added the frame offset twice (the box hung 4.5 - 9 m above the roof). The real box = .abs */
    return {t: 'box', x, y, z, l, w, h, role, abs: b};
  };
  /* boxes of the current frame in local coordinates */
  Massing.prototype.local = function (b){ const f = this.fr; return {t: 'box', x: b.x - f.ox, y: b.y - f.oy, z: b.z - f.oz, l: b.l, w: b.w, h: b.h, role: b.role, abs: b}; };

  /* 1 - Tower with brackets and a head */
  function aTower(m){
    const R = m.R, W = m.fr.W, D = m.fr.D, NL = m.NL(), FM = m.FM, avD = D - FM, sc = m.S();
    if (avD < 6 || W < 6 || NL < 2) return false;
    /* narrow envelope without room for a perpendicular tower: core at least 12 m (a 12 x 6 stair tower along the wall needs both landings at the wall) */
    const cwMin = W <= 20 && avD < 20 ? Math.min(W, 12) : Math.min(W, Math.max(6, Math.min(10 * sc, W * 0.45)));
    const cw = R.rr(cwMin, Math.max(cwMin, Math.min(W, Math.max(10, Math.min(24 * sc, W * 0.62)))));
    const cd = R.rr(Math.min(avD, Math.max(6, Math.min(10 * sc, avD * 0.5))), Math.min(avD, Math.max(22 * sc, avD * 0.55)));
    const cx = R.rr(0, W - cw), cy = FM;
    let nh = 0; if (NL >= 6 && R.chance(0.7)) nh = NL >= 11 ? R.int(2, 3) : 2;
    let nc = NL - nh; if (NL > 7 && R.chance(0.25)) nc--;
    if (nc < 2){ nc = NL; nh = 0; }
    const core = m.box(cx, cy, 0, cw, cd, nc * FH, 'core'); if (!core) return false;
    const sides = []; if (cx >= 5) sides.push('xm'); if (W - cx - cw >= 5) sides.push('xp'); if (D - cy - cd >= 5) sides.push('yp');
    const k = sides.length ? Math.max(0, Math.round((0.6 + m.dens) * R.int(1, 3))) : 0;
    let placed = 0;
    for (let i = 0; i < k * 4 && placed < k; i++){
      const sd = R.pick(sides), hh = nc >= 5 && R.chance(0.6) ? 9 : 4.5;
      const zmax = nc - hh / FH; if (zmax < 1) break;
      const z = R.int(Math.min(2, zmax), zmax) * FH;
      let b = null;
      if (sd === 'xm' || sd === 'xp'){
        const sp = sd === 'xm' ? cx : W - cx - cw, p = R.rr(5, Math.min(11, sp)), wc = R.rr(Math.min(cd, 6), cd);
        const yc = R.chance(0.6) ? cy : cy + cd - wc;
        b = m.box(sd === 'xm' ? cx - p : cx + cw, yc, z, p, wc, hh, 'cant');
      } else {
        const sp = D - cy - cd, p = R.rr(5, Math.min(10, sp)), lc = R.rr(Math.min(cw, 6), cw);
        b = m.box(cx + R.rr(0, cw - lc), cy + cd, z, lc, p, hh, 'cant');
      }
      if (b) placed++;
    }
    if (nh){
      const ovL = cx > 0 ? R.rr(0, Math.min(6, cx)) : 0, ovR = W - cx - cw > 0 ? R.rr(0, Math.min(6, W - cx - cw)) : 0;
      const ovB = D - cy - cd > 0 ? R.rr(0, Math.min(6, D - cy - cd)) : 0;
      m.box(cx - ovL, cy, nc * FH, cw + ovL + ovR, cd + ovB, nh * FH, 'head');
    }
    if (R.chance(0.45)){
      const right = W - cx - cw >= 6 && (cx < 6 || R.chance(0.5));
      const sp = right ? W - cx - cw : cx;
      if (sp >= 6){ const l = R.rr(6, Math.min(12, sp)), w = R.rr(Math.min(cd, 6), Math.min(cd, 12));
        m.box(right ? cx + cw : cx - l, cy, 0, l, w, FH * (nc >= 6 && R.chance(0.4) ? 2 : 1), 'entry'); }
    }
    return true;
  }

  /* 2 - Twin tower with bands (Building 51) or with bridges */
  function aTwin(m){
    const R = m.R, W = m.fr.W, D = m.fr.D, NL = m.NL(), FM = m.FM, avD = D - FM;
    if (W < 26 || avD < 10 || NL < 4) return false;
    const sc = m.S(), g = R.rr(6, Math.min(12, W - 20));
    const l1 = R.rr(Math.min(10 * sc, W - g - 10), Math.min(20 * sc, W - g - 10)), l2 = R.rr(Math.min(10 * sc, W - g - l1), Math.min(20 * sc, W - g - l1));
    const x1 = R.rr(0, W - (l1 + l2 + g)), x2 = x1 + l1 + g;
    /* the front is not always in one plane: towers may shift back (y1 / y2) */
    const w1 = R.rr(10, Math.min(24 * sc, avD)), w2 = R.chance(0.5) ? w1 : R.rr(10, Math.min(24 * sc, avD));
    const wmin = Math.min(w1, w2), wmax = Math.max(w1, w2);
    if (NL >= 8 && R.chance(0.6)){
      const ht = R.int(Math.max(3, Math.ceil(NL * 0.42)), NL - 3);
      if (!m.box(x1, FM, 0, l1, w1, ht * FH, 'tower0') || !m.box(x2, FM, 0, l2, w2, ht * FH, 'tower1')) return false;
      const rem = NL - ht, nh = rem >= 5 ? R.int(2, 3) : (rem >= 3 && R.chance(0.6) ? 2 : 0), nb = rem - nh;
      let z = ht * FH, wide = R.chance(0.35), lo = x1, hi = x2 + l2;
      for (let i = 0; i < nb; i++){
        let bx0, bx1, bw;
        if (!wide){ bx0 = x1 + R.rr(0, Math.min(6, l1 - 4)); bx1 = x2 + l2 - R.rr(0, Math.min(6, l2 - 4)); bw = Math.max(8, wmin - R.rr(0, Math.min(5, wmin - 8))); }
        else { bx0 = Math.max(0, x1 - R.rr(1, 4)); bx1 = Math.min(W, x2 + l2 + R.rr(1, 4)); bw = Math.min(avD, wmax + R.rr(1, 3)); }
        if (m.box(bx0, FM, z, bx1 - bx0, bw, FH, wide ? 'bandW' : 'bandN')){ lo = Math.min(lo, bx0); hi = Math.max(hi, bx1); }
        z += FH; wide = !wide;
      }
      if (nh){ const a = Math.max(0, x1 - R.rr(0, 5)), b = Math.min(W, x2 + l2 + R.rr(0, 5));
        m.box(a, FM, z, b - a, Math.min(avD, wmin + R.rr(0, 6)), nh * FH, 'head'); }
    } else {
      let n1 = NL - (R.chance(0.5) ? 0 : 1), n2 = R.int(Math.max(3, Math.ceil(NL * 0.45)), Math.max(3, NL - 1));
      if (R.chance(0.5)){ const t = n1; n1 = n2; n2 = t; }
      const headOn = NL >= 7 && R.chance(0.55) ? (n1 >= n2 ? 1 : 2) : 0;
      const dy1 = R.chance(0.2) ? R.rr(0, Math.max(0, Math.min(6, avD - w1))) : 0, dy2 = !dy1 && R.chance(0.35) ? R.rr(1.5, Math.max(1.5, Math.min(6, avD - w2))) : 0;
      const T1 = m.box(x1, FM + dy1, 0, l1, w1, (n1 - (headOn === 1 ? 2 : 0)) * FH, 'tower0');
      const T2 = m.box(x2, FM + dy2, 0, l2, w2, (n2 - (headOn === 2 ? 2 : 0)) * FH, 'tower1');
      if (!T1 || !T2) return false;
      if (headOn){ const T = headOn === 1 ? T1 : T2, ov = R.rr(0, 5), back = R.rr(0, Math.min(5, D - FM - T.w));
        const x = headOn === 1 ? Math.max(0, T.x - ov) : T.x, l = headOn === 1 ? T.l + (T.x - x) : Math.min(W - T.x, T.l + ov);
        m.box(x, T.y, top(T), l, Math.min(D - T.y, T.w + back), 2 * FH, 'head'); }
      const lmin = Math.min(top(T1), top(T2)) / FH, nbr = R.int(1, 2); let used = [];
      for (let i = 0; i < nbr * 3 && used.length < nbr; i++){
        const hb = R.chance(0.5) ? 1 : 2, zl = R.int(2, Math.max(2, lmin - hb));
        if (zl + hb > lmin || used.some(u => Math.abs(u - zl) < hb + 1.5)) continue;
        const yo0 = Math.max(T1.y, T2.y), yo1 = Math.min(T1.y + T1.w, T2.y + T2.w); if (yo1 - yo0 < 6) break;
        const wb = R.rr(6, yo1 - yo0), y = R.chance(0.6) ? yo0 : yo1 - wb;
        if (m.box(x1 + l1, y, zl * FH, g, wb, hb * FH, 'bridge')) used.push(zl);
      }
    }
    m.hint.gap = 0.6;
    return true;
  }

  /* 3 - Slab towers with bridges, crown and machine room */
  function aPlanks(m){
    const R = m.R, W = m.fr.W, D = m.fr.D, NL = m.NL(), FM = m.FM, avD = D - FM;
    if (W < 30 || avD < 8 || NL < 3) return false;
    let n = W >= 54 ? R.int(2, 3) : 2;
    const gaps = []; for (let i = 0; i < n - 1; i++) gaps.push(R.rr(6, 12));
    let avail = W - gaps.reduce((a, b) => a + b, 0);
    if (avail < 12 * n){ n = 2; gaps.length = 1; avail = W - gaps[0]; if (avail < 24) return false; }
    const ls = []; let rest = avail;
    const sc = m.S();
    for (let i = 0; i < n; i++){ const left = n - i - 1; const l = i === n - 1 ? Math.min(26 * sc, rest) : R.rr(12, Math.min(26 * sc, rest - 12 * left)); ls.push(l); rest -= l; }
    let x = R.rr(0, Math.max(0, rest)); const S = [];
    const tallI = R.int(0, n - 1);
    for (let i = 0; i < n; i++){
      const w = R.rr(Math.min(8, avD), Math.min(16 * sc, avD)), lv = i === tallI ? NL : R.int(Math.max(2, Math.ceil(NL * 0.45)), NL);
      const y = R.chance(0.6) ? FM : FM + R.rr(0, Math.max(0, Math.min(6, avD - w)));
      const b = m.box(x, y, 0, ls[i], w, lv * FH, 'slab' + i); if (!b) return false;
      S.push(b); x += ls[i] + (gaps[i] || 0);
    }
    for (let i = 0; i < n - 1; i++){
      if (!R.chance(0.7)) continue;
      const A = S[i], B = S[i + 1], lmin = Math.min(top(A), top(B)) / FH, hb = R.chance(0.5) ? 1 : 2;
      if (lmin - hb < 2) continue;
      const zl = R.int(2, lmin - hb), y0 = Math.max(A.y, B.y), y1 = Math.min(A.y + A.w, B.y + B.w); if (y1 - y0 < 6) continue;
      const wb = R.rr(6, y1 - y0), y = R.chance(0.6) ? y0 : y1 - wb;
      m.box(A.x + A.l, y, zl * FH, B.x - A.x - A.l, wb, hb * FH, 'bridge');
    }
    const low = S.slice().sort((a, b) => top(a) - top(b))[0];
    if (R.chance(0.55) && top(low) + 9 <= NL * FH + EPS){
      const back = R.rr(1, Math.max(1, Math.min(4, D - low.y - low.w)));
      m.box(low.x, low.y, top(low), low.l, low.w + back, 2 * FH, 'crown');
    }
    if (R.chance(0.5)){
      const c = S.filter(b => top(b) + FH <= NL * FH + EPS && b !== low && b.l >= 12 && b.w >= 8);
      if (c.length){ const b = R.pick(c); m.box(b.x + b.l - 6 - R.rr(0, 2), b.y + b.w - 6 - R.rr(0, 1), top(b), 6, 6, FH, 'mech'); }
    }
    return true;
  }

  /* 4 - Ziggurat / terraces */
  function aZiggurat(m){
    const R = m.R, W = m.fr.W, D = m.fr.D, NL = m.NL(), FM = m.FM;
    if (W < 16 || D - FM < 14 || NL < 2) return false;
    const n = R.int(2, Math.min(5, NL));
    const hs = Array(n).fill(1), capZ = Math.max(4, Math.ceil(NL / n) + 1); let left = NL - n - (NL > 6 && R.chance(0.3) ? 1 : 0);
    while (left > 0){ const i = R.int(0, n - 1); if (hs[i] < capZ){ hs[i]++; left--; } else if (hs.every(v => v >= capZ)) break; }
    const mode = R.pick(['front', 'front', 'frontside', 'center', 'side', 'back']);
    let x0 = R.rr(0, Math.min(4, W * 0.1)), x1 = W - R.rr(0, Math.min(4, W * 0.1)), y0 = FM, y1 = D - R.rr(0, 3), z = 0;
    const big = () => R.rr(6.5, 9), small = () => R.chance(0.5) ? 0 : R.rr(1.5, 4);
    let last = null, cnt = 0;
    for (let i = 0; i < n; i++){
      if (x1 - x0 < 8 || y1 - y0 < 8){
        /* the step does not fit: the remaining storeys = a tower on the last terrace (narrower, at the back / side edge), not an extension of the step
           (otherwise a flat slab without terraces appeared) */
        const rest = hs.slice(i).reduce((a, b) => a + b, 0);
        if (last && rest > 0){ const L = last, tl = Math.min(L.l, R.rr(Math.min(L.l, 6), Math.max(6, L.l * 0.6))), tw = Math.min(L.w, R.rr(Math.min(L.w, 6), Math.max(6, L.w * 0.7)));
          if (m.box(L.x + R.rr(0, L.l - tl), L.y + L.w - tw, top(L), tl, tw, rest * FH, 'zikT')) cnt++; }
        break;
      }
      const b = m.box(x0, y0, z, x1 - x0, y1 - y0, hs[i] * FH, i === n - 1 && hs[i] === 1 ? 'crown' : 'step' + i);
      if (!b) break; last = b; cnt++;
      z += hs[i] * FH;
      if (mode === 'front'){ y0 += big(); const s = small(); if (R.chance(0.5)) x0 += s; else x1 -= s; }
      else if (mode === 'frontside'){ y0 += big(); if (R.chance(0.5)) x0 += big(); else x1 -= big(); }
      else if (mode === 'center'){ y0 += big(); x0 += R.chance(0.5) ? big() : small(); x1 -= R.chance(0.5) ? big() : small(); y1 -= small(); }
      else if (mode === 'side'){ x0 += big(); y1 -= small(); }
      else { y1 -= big(); x0 += small(); }
    }
    return cnt >= 2;                                          // we do not return a ziggurat with a single step (another archetype is chosen)
  }

  /* 5 - Core with a ridge of repeated modules (Building 52) */
  function aRidge(m){
    const R = m.R, W = m.fr.W, D = m.fr.D, NL = m.NL(), FM = m.FM, avD = D - FM;
    if (W < 22 || avD < 10 || NL < 5) return false;
    const both = W >= 40 && R.chance(0.4);
    const sc = m.S(), cl = R.rr(10, Math.min(16 * sc, W * 0.4)), cw = R.rr(Math.min(12 * sc, avD), Math.min(22 * sc, avD));
    const spaceTot = W - cl; if (spaceTot < 8) return false;
    const sL = both ? R.rr(8, Math.min(16, spaceTot - 8)) : 0, cx = both ? sL : R.rr(0, Math.max(0, spaceTot - 8) * 0.3);
    const core = m.box(cx, FM, 0, cl, cw, NL * FH, 'core'); if (!core) return false;
    const per = R.chance(0.7) ? 2 : 3, mh = per === 2 ? 1 : 2, st = R.int(1, 2);
    const sideMods = (side) => {
      const sp = side > 0 ? W - cx - cl : cx; if (sp < 8) return;
      const lA = R.rr(8, Math.min(16 * sc, sp)), lB = Math.max(8, lA - R.rr(0, 4)), wm = R.rr(Math.min(8, cw), Math.min(12 * sc, cw));
      const yb = R.chance(0.75) ? FM : FM + cw - wm;
      let i = 0;
      for (let lv = st + (side < 0 ? 1 : 0); lv + mh <= NL; lv += per){
        const l = i % 2 ? lB : lA;
        m.box(side > 0 ? cx + cl : cx - l, yb, lv * FH, l, wm, mh * FH, i % 2 ? 'modB' : 'modA'); i++;
      }
    };
    sideMods(1); if (both) sideMods(-1);
    else if (cx >= 6 && R.chance(0.5)){
      const p = R.rr(5, Math.min(9, cx)); for (let lv = R.int(3, 4); lv + 2 <= NL - 1; lv += R.int(4, 6))
        m.box(cx - p, FM + R.rr(0, Math.max(0, cw - 12)), lv * FH, p, Math.min(cw, R.rr(8, 14)), 2 * FH, 'cant');
    }
    return true;
  }

  /* 6 - Long block on pylons (+ core, cap) */
  function aPylons(m){
    const R = m.R, W = m.fr.W, D = m.fr.D, NL = m.NL(), FM = m.FM, avD = D - FM;
    if (W < 38 || avD < 12 || NL < 6) return false;
    const bw = R.rr(12, Math.min(20, avD)), bh = R.int(2, 3);
    if (NL - bh < 3) return false;
    /* fix: the block was never higher than the 8th storey (building ~58 m at H 100) - with high H both zb and the cap (tower on the block) grow */
    const zb = R.int(3, Math.max(3, Math.min(NL - bh - (NL - bh > 4 && R.chance(0.5) ? 1 : 0), Math.max(8, Math.floor(NL * 0.5)))));
    const bl = R.rr(Math.max(36, W * 0.75), W), bx = R.rr(0, W - bl);
    const ps = R.pick([5, 6]), G = R.pick([12, 12, 12.5, 13.5]);
    let sl = R.rr(8, Math.min(14, bl * 0.3));
    const variant = bl - sl - 6 >= 2 * ps + G ? (bl >= 2 * (2 * ps + G) + 6 && R.chance(0.3) ? 'pairs' : 'core') : 'tee';
    const py = R.pick([FM, FM + bw - ps, FM + r2((bw - ps) / 2)]);
    if (variant === 'core'){
      if (!m.box(bx, FM, 0, sl, bw, zb * FH, 'support')) return false;
      const p2 = bx + bl - ps - R.rr(0, 2), p1 = p2 - G - ps;
      m.box(p1, py, 0, ps, ps, zb * FH, 'pylon'); m.box(p2, py, 0, ps, ps, zb * FH, 'pylon');
    } else if (variant === 'pairs'){
      for (const p1 of [bx + R.rr(0, 2), bx + bl - 2 * ps - G - R.rr(0, 2)]){ m.box(p1, py, 0, ps, ps, zb * FH, 'pylon'); m.box(p1 + ps + G, py, 0, ps, ps, zb * FH, 'pylon'); }
    } else {
      sl = R.rr(12, Math.min(18, bl * 0.45));
      if (!m.box(bx + r2((bl - sl) / 2), FM, 0, sl, bw, zb * FH, 'support')) return false;
    }
    const B = m.box(bx, FM, zb * FH, bl, bw, bh * FH, 'block'); if (!B) return false;
    const room = NL - zb - bh;
    if (room >= 1 && (room >= 3 || R.chance(0.6))){
      const lv = room >= 4 ? R.int(Math.ceil(room * 0.7), room) : Math.min(room, R.int(1, 2));
      const cl = R.rr(12, Math.min(lv >= 4 ? 20 : 26, bl * 0.55)), cx = bx + R.rr(0, bl - cl), back = R.rr(0, Math.max(0, Math.min(5, D - FM - bw)));
      m.box(cx, FM, top(B), cl, Math.min(D - FM, bw + back), lv * FH, lv >= 4 ? 'tower' : 'cap');
    }
    m.hint.perp = 0.5;
    return true;
  }

  /* 7 - L / U with a courtyard and galleries */
  function aLU(m){
    const R = m.R, W = m.fr.W, D = m.fr.D, NL = m.NL(), FM = m.FM, avD = D - FM;
    if (W < 28 || avD < 22 || NL < 2) return false;
    const x0 = R.rr(0, 3), x1 = W - R.rr(0, 3), Wm = x1 - x0;
    const wk = R.rr(10, Math.min(18, avD - 12)), yk = D - wk;
    const full = R.int(0, 2);                                   // at least one mass (rear block / wing) at full height
    const hk = full === 0 ? NL : R.int(Math.max(2, Math.ceil(NL * 0.4)), NL);
    if (!m.box(x0, yk, 0, Wm, wk, hk * FH, 'back')) return false;
    let U = Wm >= 40 && R.chance(0.7);
    const lwL = R.rr(10, Math.min(16, Wm * 0.3)), lwR = U ? R.rr(10, Math.min(16, Wm * 0.3)) : 0;
    if (U && Wm - lwL - lwR < 18) U = false;
    const hL = full === 1 ? NL : R.int(2, NL), hR = full === 2 ? NL : R.int(2, NL);
    const wL = m.box(x0, FM, 0, lwL, yk - FM, hL * FH, 'wingL');
    const wR = U ? m.box(x1 - lwR, FM, 0, lwR, yk - FM, hR * FH, 'wingR') : null;
    if (!wL) return false;
    if (U && wR && R.chance(0.45)){
      const hb = R.chance(0.5) ? 1 : 2, lmin = Math.min(hL, hR);
      if (lmin - hb >= 2){ const zl = R.int(2, lmin - hb); m.box(x0 + lwL, FM, zl * FH, Wm - lwL - lwR, R.rr(6, Math.min(10, yk - FM - 12)), hb * FH, 'bridge'); }
    }
    if (NL - hk >= 1 && R.chance(0.45)){
      const t = R.rr(6.5, Math.min(9, wk - 4)), n = Math.min(NL - hk, R.int(1, 2));
      if (wk - t >= 4) m.box(x0 + R.rr(0, 6), yk + t, hk * FH, Wm - R.rr(0, 6) - R.rr(0, 6), wk - t, n * FH, 'step1');
    }
    m.hint.faces = {ym: 0.3, yp: 0.2};
    return true;
  }

  /* 8 - Tetris of shifted boxes */
  function aTetris(m){
    const R = m.R, W = m.fr.W, D = m.fr.D, NL = m.NL(), FM = m.FM, avD = D - FM;
    if (W < 12 || avD < 8 || NL < 2) return false;
    const n = R.int(2, Math.min(6, NL));
    const hs = Array(n).fill(1), capT = Math.max(3, Math.ceil(NL / n) + 1); let left = NL - n;
    while (left > 0){ const i = R.int(0, n - 1); if (hs[i] < capT){ hs[i]++; left--; } else if (hs.every(v => v >= capT)) break; }
    let prev = null, z = 0, first = null; const sc = m.S();
    for (let i = 0; i < n; i++){
      let b = null;
      for (let tr = 0; tr < 8 && !b; tr++){
        const l = R.rr(Math.min(10 * sc, W), Math.min(26 * sc, W)), w = R.rr(Math.min(10 * sc, avD), Math.min(22 * sc, avD));
        let x, y;
        if (!prev){ x = R.rr(0, W - l); y = R.chance(0.3) ? FM + R.rr(0, Math.max(0, Math.min(6, avD - w))) : FM; }
        else {
          const dx = R.pick([0, 0, 1, -1]) * R.rr(3, 8);
          x = clamp(r2(prev.x + dx + (R.chance(0.5) ? 0 : prev.l - l)), 0, W - l);
          const ym = R.wpick(['flush', 'small', 'big', 'back'], [4, 2, 2, 1]);
          y = ym === 'flush' ? FM : ym === 'small' ? prev.y + R.rr(1.5, 4) : ym === 'big' ? prev.y + R.rr(6.5, 9) : FM;
          if (ym === 'back') y = Math.max(FM, D - w);
          y = clamp(y, FM, D - w);
          const ox = Math.min(x + l, prev.x + prev.l) - Math.max(x, prev.x), oy = Math.min(y + w, prev.y + prev.w) - Math.max(y, prev.y);
          if (ox < 6 || oy < 6 || ox * oy < 0.4 * l * w) continue;
        }
        b = m.box(x, y, z, l, w, hs[i] * FH, 'tet' + i);
      }
      if (!b){
        /* the box did not fit: do not discard the remaining storeys (the building should fill H) - a smaller superstructure on the last box */
        const rest = hs.slice(i).reduce((a, c) => a + c, 0);
        if (prev && rest > 0){ const cl = R.rr(Math.min(prev.l, 6), prev.l), cw = R.rr(Math.min(prev.w, 6), prev.w);
          m.box(prev.x + R.rr(0, prev.l - cl), prev.y + R.rr(0, prev.w - cw), top(prev), cl, cw, rest * FH, 'tetT'); }
        break;
      }
      if (!first) first = b;
      prev = b; z += hs[i] * FH;
    }
    if (!first) return false;
    const b0 = first;
    if (R.chance(0.45)){
      const right = W - b0.x - b0.l >= 6 && (b0.x < 6 || R.chance(0.5)), sp = right ? W - b0.x - b0.l : b0.x;
      if (sp >= 6){ const l = R.rr(6, Math.min(12, sp)); m.box(right ? b0.x + b0.l : b0.x - l, FM, 0, l, R.rr(Math.min(6, b0.w), b0.w), R.int(1, Math.min(2, NL)) * FH, 'annex'); }
    }
    return true;
  }

  /* 9 - Megaframe: leg + beam + core (or a gate from two legs) */
  function aMegaframe(m){
    const R = m.R, W = m.fr.W, D = m.fr.D, NL = m.NL(), FM = m.FM, avD = D - FM;
    if (W < 32 || avD < 12 || NL < 7) return false;
    const ll = R.rr(6, 8), lw = R.rr(12, Math.min(18, avD)), lx = R.rr(0, 3);
    const nb = R.int(Math.max(4, Math.ceil(NL * 0.5)), NL - 3);
    const gate = W >= 44 && R.chance(0.3);
    const G = R.rr(10, Math.min(24, W - lx - ll - (gate ? ll : 10)));
    if (!m.box(lx, FM, 0, ll, lw, nb * FH, 'leg')) return false;
    const cx = lx + ll + G;
    let beamEnd;
    if (gate){
      if (!m.box(cx, FM, 0, ll, lw, nb * FH, 'leg')) return false;
      beamEnd = cx + ll;
      if (W - beamEnd >= 12 && R.chance(0.6)){ const tl = R.rr(10, Math.min(16, W - beamEnd)); m.box(beamEnd, FM, 0, tl, R.rr(Math.min(lw, 12), Math.min(22, avD)), R.int(nb + 1, NL) * FH, 'core'); }
    } else {
      const cl = R.rr(10, Math.min(16, W - cx)), cw = R.rr(Math.max(lw, Math.min(14, avD)), Math.min(22, avD));
      if (cl < 10 || !m.box(cx, FM, 0, cl, cw, NL * FH, 'core')) return false;
      beamEnd = cx;
    }
    const bw = R.chance(0.5) ? lw : Math.min(avD, lw + R.rr(0, 4));
    const bh = nb + 2 <= NL ? 2 : 1;
    if (!m.box(lx, FM, nb * FH, beamEnd - lx, bw, bh * FH, 'beam')) return false;
    if (gate && nb + bh < NL && R.chance(0.5)){ const hl = R.rr(10, Math.min(20, beamEnd - lx)); m.box(lx + R.rr(0, beamEnd - lx - hl), FM, (nb + bh) * FH, hl, bw, Math.min(2, NL - nb - bh) * FH, 'head'); }
    if (R.chance(0.5) && nb >= 3){
      const ph = Math.min(2, nb - 2), pw = R.rr(8, Math.min(lw, avD));
      m.box(lx + ll, FM + R.rr(0, Math.max(0, lw - pw)), 0, G, pw, ph * FH, 'podium0');
    }
    return true;
  }

  /* 10 - Cluster of towers with connecting bridges */
  function aCluster(m){
    const R = m.R, W = m.fr.W, D = m.fr.D, NL = m.NL(), FM = m.FM, avD = D - FM;
    if (W < 28 || avD < 10 || NL < 4) return false;
    const nc = W >= 56 ? R.int(2, 3) : 2, nr = avD >= 40 && R.chance(0.5) ? 2 : 1;
    const part = (tot, k, minS) => { const gaps = [], sz = []; for (let i = 0; i < k - 1; i++) gaps.push(R.rr(6, 10));
      let av = tot - gaps.reduce((a, b) => a + b, 0); if (av < minS * k) return null;
      const ws = []; let s = 0; for (let i = 0; i < k; i++){ const w = R.range(0.7, 1.3); ws.push(w); s += w; }
      let pos = 0; for (let i = 0; i < k; i++){ const v = i === k - 1 ? av - sz.reduce((a, b) => a + b, 0) : Math.max(minS, r2(av * ws[i] / s)); sz.push(v); }
      if (sz[k - 1] < minS) return null;
      const out = []; for (let i = 0; i < k; i++){ out.push([pos, sz[i]]); pos += sz[i] + (gaps[i] || 0); } return out; };
    const cols = part(W, nc, 10), rows = part(avD, nr, 10); if (!cols || !rows) return false;
    const T = [], tallI = R.int(0, nc * nr - 1);
    rows.forEach(([ry, rh], ri) => cols.forEach(([cx, cw], ci) => {
      const i = ri * nc + ci; let x0 = cx + (ci > 0 ? R.rr(0, 3) : 0), x1 = cx + cw - (ci < nc - 1 ? R.rr(0, 3) : 0);
      let y0 = FM + ry + (ri > 0 ? R.rr(0, 3) : (R.chance(0.7) ? 0 : R.rr(0, 3))), y1 = FM + ry + rh - (ri < nr - 1 ? R.rr(0, 3) : R.rr(0, 3));
      if (x1 - x0 < 8) x1 = x0 + 8; if (y1 - y0 < 8) y1 = y0 + 8;
      const lv = i === tallI ? NL : R.int(Math.max(2, Math.ceil(NL * 0.35)), NL);
      const head = lv >= 7 && R.chance(0.35);
      const b = m.box(x0, y0, 0, x1 - x0, y1 - y0, (lv - (head ? 2 : 0)) * FH, 'tower' + i);
      if (b){ T.push({b, ci, ri});
        if (head){ const ovB = ri === nr - 1 ? R.rr(0, Math.min(4, D - (y1))) : 0, ovL = ci === 0 ? R.rr(0, Math.min(4, x0)) : 0, ovR = ci === nc - 1 ? R.rr(0, Math.min(4, W - x1)) : 0;
          m.box(x0 - ovL, y0, top(b), x1 - x0 + ovL + ovR, y1 - y0 + ovB, 2 * FH, 'head'); } }
    }));
    for (const A of T) for (const B of T){
      if (A === B || !R.chance(0.55)) continue;
      const a = A.b, b = B.b;
      if (B.ci === A.ci + 1 && B.ri === A.ri){
        const y0 = Math.max(a.y, b.y), y1 = Math.min(a.y + a.w, b.y + b.w), lmin = Math.min(top(a), top(b)) / FH;
        if (y1 - y0 < 6 || lmin < 4) continue;
        const hb = R.chance(0.5) ? 1 : 2, zl = R.int(2, lmin - hb), wb = R.rr(6, Math.min(12, y1 - y0));
        m.box(a.x + a.l, R.chance(0.5) ? y0 : y1 - wb, zl * FH, b.x - a.x - a.l, wb, hb * FH, 'bridge');
      } else if (B.ri === A.ri + 1 && B.ci === A.ci){
        const x0 = Math.max(a.x, b.x), x1 = Math.min(a.x + a.l, b.x + b.l), lmin = Math.min(top(a), top(b)) / FH;
        if (x1 - x0 < 6 || lmin < 4) continue;
        const hb = R.chance(0.5) ? 1 : 2, zl = R.int(2, lmin - hb), lb = R.rr(6, Math.min(12, x1 - x0));
        m.box(R.chance(0.5) ? x0 : x1 - lb, a.y + a.w, zl * FH, lb, b.y - a.y - a.w, hb * FH, 'bridge');
      }
    }
    return T.length >= 2;
  }

  /* 11 - Massive block with a superstructure and an annex (also for small envelopes) */
  function aBlock(m){
    const R = m.R, W = m.fr.W, D = m.fr.D, NL = m.NL(), FM = m.FM, avD = D - FM;
    if (W < 6 || avD < 6 || NL < 1) return false;
    const lMin = W <= 20 && avD < 20 ? Math.min(W, 12) : Math.min(W, Math.max(6, W * 0.55));
    const l = m.simple ? W : R.rr(lMin, W), w = m.simple ? avD : R.rr(Math.min(avD, Math.max(6, avD * 0.6)), avD);
    const x = R.rr(0, W - l), nb = m.simple || NL <= 1 ? NL : NL <= 3 ? NL - 1 : R.int(Math.max(2, NL - 3), NL - 1);
    const B = m.box(x, FM, 0, l, w, nb * FH, 'block'); if (!B) return false;
    if (NL - nb >= 1){
      const l2 = R.rr(Math.min(l, 6), Math.min(W, l + 4)), w2 = R.rr(Math.min(w, 6), Math.min(avD, w + 3));
      const x2 = clamp(r2(x + R.range(-2, l - l2 + 2)), 0, W - l2);
      m.box(x2, FM, top(B), l2, w2, (NL - nb) * FH, 'cap');
    }
    if (!m.simple && R.chance(0.5)){ const right = W - x - l >= 6, sp = right ? W - x - l : x;
      if (sp >= 6){ const al = R.rr(6, Math.min(12, sp)); m.box(right ? x + l : x - al, FM, 0, al, R.rr(Math.min(6, w), w), R.int(1, Math.max(1, Math.min(3, nb - 1))) * FH, 'annex'); } }
    return true;
  }

  /* Podium - base under the upper archetype (podium roof = terrace) */
  function withPodium(m, upper){
    const R = m.R, W = m.fr.W, D = m.fr.D, NL = m.NL(), FM = m.FM;
    const hp = NL >= 9 && R.chance(0.45) ? 2 : 1;
    let px0 = R.rr(0, 3), px1 = W - R.rr(0, 3), py0 = FM, py1 = D - R.rr(0, 3);
    const t = R.pick([0, 0, 6.5, 7.5]);
    const ox = px0 + R.rr(0, 2), uw = px1 - ox - R.rr(0, 2), n0 = m.boxes.length;
    m.push({ox: m.fr.ox + ox, oy: m.fr.oy + py0, oz: m.fr.oz + hp * FH, W: uw, D: py1 - py0, H: m.fr.H - hp * FH}, t);
    const ok = upper.fn(m);
    m.pop();
    if (!ok) return false;
    /* look check: the podium must not be a huge empty roof - when the upper archetype covers < 60 % of its area, the podium shrinks
       to the outline of the upper masses + 4.5 - 8 m (terrace for stair towers) */
    const up = m.boxes.slice(n0).filter(b => Math.abs(b.z - (m.fr.oz + hp * FH)) < EPS);
    if (up.length){
      let a = 0, ux0 = 1e9, uy1 = -1e9, ux1 = -1e9; for (const b of up){ a += b.l * b.w; ux0 = Math.min(ux0, b.x - m.fr.ox); ux1 = Math.max(ux1, b.x + b.l - m.fr.ox); uy1 = Math.max(uy1, b.y + b.w - m.fr.oy); }
      if (a < 0.6 * (px1 - px0) * (py1 - py0)){
        const mg = () => R.rr(4.5, 8);
        px0 = Math.max(px0, r2(ux0 - mg())); px1 = Math.min(px1, r2(ux1 + mg())); py1 = Math.min(py1, r2(uy1 + mg()));
      }
    }
    const k = px1 - px0 >= 30 ? R.int(1, 3) : 1; let x = px0;
    for (let i = 0; i < k; i++){
      const l = i === k - 1 ? px1 - x : R.rr(10, Math.max(10, (px1 - x) - 10 * (k - i - 1)));
      m.box(x, py0, 0, l, py1 - py0, hp * FH, 'podium' + (i % 2)); x += l;
    }
    return true;
  }

  /* 12 - Box on pylons (pilotis): body above 1 - 2 storeys of columns, cantilevered on all sides (lower bevel), also for small envelopes */
  function aPilotis(m){
    const R = m.R, W = m.fr.W, D = m.fr.D, NL = m.NL(), FM = m.FM, avD = D - FM, sc = m.S();
    if (W < 12 || avD < 8 || NL < 3) return false;
    const zp = NL >= 7 && R.chance(0.4) ? 2 : 1;
    const l = R.rr(Math.min(W, Math.max(12, W * 0.6)), Math.min(W, 30 * sc)), w = R.rr(Math.min(avD, Math.max(8, avD * 0.6)), Math.min(avD, 22 * sc));
    const x = R.rr(0, W - l), y = FM + (R.chance(0.3) ? R.rr(0, avD - w) : 0);
    const ps = R.pick([4, 4.5, 5]), inX = R.rr(1, Math.min(3, l / 4)), inY = R.rr(1, Math.min(3, w / 4));
    const nx = l >= 26 && R.chance(0.5) ? 3 : 2, ny = w >= 16 && R.chance(0.5) ? 2 : 1;
    const xs = []; for (let i = 0; i < nx; i++) xs.push(r2(x + inX + (l - 2 * inX - ps) * i / (nx - 1)));
    const ys = ny === 1 ? [r2(y + (w - ps) / 2)] : [y + inY, y + w - inY - ps];
    let n = 0; for (const px of xs) for (const py of ys) if (m.box(px, py, 0, ps, ps, zp * FH, 'pylon')) n++;
    if (n < 2) return false;
    const nb = Math.min(NL - zp, R.int(Math.min(NL - zp, 2), Math.max(2, NL - zp)));
    const B = m.box(x, y, zp * FH, l, w, nb * FH, 'body'); if (!B) return false;
    if (NL - zp - nb >= 1){ const cl = R.rr(Math.min(l, 6), l * 0.7), cw = R.rr(Math.min(w, 6), w * 0.8);
      m.box(x + R.rr(0, l - cl), y + R.rr(0, w - cw), top(B), cl, cw, (NL - zp - nb) * FH, 'cap'); }
    m.hint.perp = 0.3;
    return true;
  }

  /* 13 - Campus: a large lot divided into 2 - 3 plots, each with a different archetype, joined by a bridge (look check: a large envelope must not
     be a narrow object in a corner) */
  function aCampus(m){
    const R = m.R, W = m.fr.W, D = m.fr.D, H = m.fr.H, FM = m.FM;
    if (W < 50 || D - FM < 24) return false;
    const k = W >= 84 ? 3 : (W >= 66 && R.chance(0.4) ? 3 : 2);
    const gaps = []; for (let i = 0; i < k - 1; i++) gaps.push(R.rr(6, 12));
    let av = W - gaps.reduce((a, b) => a + b, 0); if (av < 24 * k) return false;
    const ws = []; let rest = av;
    for (let i = 0; i < k; i++){ const left = k - i - 1; const w = i === k - 1 ? rest : R.rr(24, rest - 24 * left); ws.push(w); rest -= w; }
    const tallI = R.int(0, k - 1); let x = 0, made = 0; const used = new Set(), parts = [];
    for (let i = 0; i < k; i++){
      const Hp = i === tallI ? H : Math.max(13.5, Math.floor(H * R.range(0.45, 0.9) / FH) * FH);
      const dy = R.chance(0.4) ? R.rr(0, Math.min(8, (D - FM) * 0.25)) : 0, Dp = D - dy;
      const pool = ARCH.filter(a => a.parcel && !used.has(a.id) && Hp >= a.minH - EPS && ws[i] >= a.minW && Dp >= a.minD);
      const n0 = m.boxes.length;
      for (let tr = 0; tr < 3 && pool.length; tr++){
        const a = R.wpick(pool, pool.map(q => q.wt));
        m.push({ox: m.fr.ox + x, oy: m.fr.oy + dy, oz: m.fr.oz, W: ws[i], D: Dp, H: Hp}, FM);
        const ok = a.fn(m); m.pop();
        if (ok && m.boxes.length > n0){ used.add(a.id); made++; parts.push(m.boxes.slice(n0)); break; }
        m.boxes.length = n0; pool.splice(pool.indexOf(a), 1);
      }
      x += ws[i] + (gaps[i] || 0);
    }
    if (made < 2) return false;
    // bridges between neighboring plots (nearest boxes, overlap in y >= 6)
    for (let i = 0; i + 1 < parts.length; i++){
      const A = parts[i].filter(b => b.z < EPS).sort((a, b) => (b.x + b.l) - (a.x + a.l))[0], B = parts[i + 1].filter(b => b.z < EPS).sort((a, b) => a.x - b.x)[0];
      if (!A || !B || B.x - A.x - A.l > 16 || B.x - A.x - A.l < 4) continue;
      const y0 = Math.max(A.y, B.y), y1 = Math.min(A.y + A.w, B.y + B.w), lmin = Math.min(top(A), top(B)) / FH;
      if (y1 - y0 < 6 || lmin < 4 || !R.chance(0.75)) continue;
      const hb = R.chance(0.6) ? 1 : 2, zl = R.int(2, lmin - hb), wb = R.rr(6, Math.min(12, y1 - y0));
      m.box(A.x + A.l - m.fr.ox, (R.chance(0.5) ? y0 : y1 - wb) - m.fr.oy, zl * FH, B.x - A.x - A.l, wb, hb * FH, 'bridge');
    }
    m.hint.gap = 0.4;
    return true;
  }

  /* Subdivision of tall masses (look check: 58 % of tall buildings = one smooth extrusion): a box >= 8 storeys is split into a lower
     part and an upper part cantilevered by 1 - 3 m (on all sides or on two opposite ones) with a lower bevel - a different look group.
     The lower roof stays fully covered (no new need), the lower level of the upper part disappears into the bevel (C++ ground-floor loop). */
  function articulate(m){
    const R = m.R, W = m.fr.W, D = m.fr.D;
    for (const b of m.boxes.slice()){
      if (b.h < 36 - EPS || !/^(core|tower\d*|slab\d|block|back|wingL|wingR|step\d|tet\d|zikT|body|leg|support)$/.test(b.role)) continue;
      if (!R.chance(0.6)) continue;
      const n = Math.round(b.h / FH), k = R.int(Math.max(3, Math.round(n * 0.35)), n - 3);
      for (let tr = 0; tr < 3; tr++){
        const mode = R.wpick(['all', 'x', 'y'], [2, 2, 1]), o = R.pick([1, 1.5, 2, 2.5, 3]);
        let x0 = b.x, x1 = b.x + b.l, y0 = b.y, y1 = b.y + b.w;
        if (mode !== 'y'){ x0 -= o; x1 += o; } if (mode !== 'x'){ y0 -= o; y1 += o; }
        if (x0 < -EPS || y0 < -EPS || x1 > W + EPS || y1 > D + EPS) continue;
        const z0 = b.z + k * FH, U = {t: 'box', x: x0, y: y0, z: z0, l: x1 - x0, w: y1 - y0, h: top(b) - z0, role: b.role + 'U'};
        const A = aabb(U); if (m.boxes.some(q => q !== b && ovl(A, aabb(q), 0.05))) continue;
        const mm = mode === 'all' ? 'all' : mode === 'x' ? 'y' : 'x';
        const d = Math.min(o, R.pick([1, 1.5, 2])), h = R.pick([1.5, 2, 3]);
        if ((mm !== 'x' && d > U.l / 4) || (mm !== 'y' && d > U.w / 4)) continue;
        b.h = k * FH; U.bevB = {m: mm, d, h}; U.noBevB = true; m.boxes.push(U); break;
      }
    }
  }

  /* Enrichment of masses (after the archetype, in the whole envelope): rear wing into unused depth, annex, cantilevered cap on the roof,
     bracket on the side of a tall box. Overlap protection is in m.box; the front strip FM stays free for stair towers. */
  function enrich(m){
    const R = m.R, W = m.fr.W, D = m.fr.D, NL = m.NL(), FM = m.FM;
    const nb0 = m.boxes.length;
    let area = 0; for (const b of m.boxes) if (b.z < EPS) area += b.l * b.w;
    const fill = area / (W * D);
    let want = R.int(0, 1) + (R.chance(m.dens) ? 1 : 0) + (nb0 < 3 ? 2 : 0) + (nb0 < 2 ? 1 : 0) + (fill < 0.3 ? 2 : fill < 0.45 ? 1 : 0);
    const covered = b => m.boxes.some(q => q !== b && Math.abs(q.z - top(b)) < 0.05 && q.x <= b.x + 0.01 && q.y <= b.y + 0.01 && q.x + q.l >= b.x + b.l - 0.01 && q.y + q.w >= b.y + b.w - 0.01);
    for (let it = 0; it < want * 6 && want > 0; it++){
      const kind = R.wpick(['back', 'side', 'cap', 'cant'], [3, 1.5, 3, 2.5]);
      let b = null;
      if (kind === 'back'){
        const y1 = Math.max(...m.boxes.map(q => q.y + q.w)), free = D - y1; if (free < 8) continue;
        const B = R.pick(m.boxes.filter(q => Math.abs(q.y + q.w - y1) < 0.05 && q.z < EPS)); if (!B) continue;
        const l = R.rr(Math.min(B.l, 10), Math.min(W, B.l + 10)), x = clamp(r2(B.x + R.range(-6, 6)), 0, W - l);
        const lv = R.int(1, Math.max(1, Math.round(top(B) / FH * R.range(0.4, 0.85))));
        b = m.box(x, y1, 0, l, R.rr(8, Math.min(free, 22)), lv * FH, 'back2');
      } else if (kind === 'side'){
        const x0 = Math.min(...m.boxes.map(q => q.x)), x1 = Math.max(...m.boxes.map(q => q.x + q.l));
        const right = W - x1 >= 8 && (x0 < 8 || R.chance(0.5)), sp = right ? W - x1 : x0; if (sp < 8) continue;
        const B = R.pick(m.boxes.filter(q => q.z < EPS && Math.abs((right ? q.x + q.l : q.x) - (right ? x1 : x0)) < 0.05)); if (!B) continue;
        const l = R.rr(8, Math.min(16, sp)), w = R.rr(Math.min(8, B.w), Math.min(D - B.y, B.w + 6));
        b = m.box(right ? x1 : x0 - l, B.y, 0, l, w, R.int(1, Math.max(1, Math.min(4, Math.round(top(B) / FH) - 1))) * FH, 'annex2');
      } else if (kind === 'cap'){
        const C = m.boxes.filter(q => !covered(q) && top(q) + FH <= NL * FH + EPS && q.l >= 8 && q.w >= 8); if (!C.length) continue;
        const B = R.pick(C), lv = R.int(1, Math.min(3, NL - top(B) / FH));
        const l = R.rr(Math.min(8, B.l), Math.min(W, B.l + 6)), w = R.rr(Math.min(8, B.w), Math.min(D - FM, B.w + 5));
        const x = clamp(r2(B.x + R.range(-6, B.l - l + 6)), 0, W - l), y = clamp(r2(B.y + R.range(-1, B.w - w + 5)), FM, D - w);
        const ox = Math.min(x + l, B.x + B.l) - Math.max(x, B.x), oy = Math.min(y + w, B.y + B.w) - Math.max(y, B.y);
        if (ox < 6 || oy < 6 || ox * oy < 0.5 * l * w) continue;
        b = m.box(x, y, top(B), l, w, lv * FH, 'cap2');
      } else {
        const C = m.boxes.filter(q => q.h >= 18); if (!C.length) continue;
        const B = R.pick(C), sd = R.pick(['xm', 'xp', 'yp']), hh = R.chance(0.6) ? 9 : 4.5;
        const zl = R.int(Math.max(2, B.z / FH + 2), Math.max(2, top(B) / FH - hh / FH)) * FH; if (zl + hh > top(B) + EPS) continue;
        if (sd === 'yp'){ const sp = D - B.y - B.w; if (sp < 5) continue; const p = R.rr(5, Math.min(9, sp)), lc = R.rr(Math.min(6, B.l), Math.min(16, B.l));
          b = m.box(B.x + R.rr(0, B.l - lc), B.y + B.w, zl, lc, p, hh, 'cant2'); }
        else { const sp = sd === 'xm' ? B.x : W - B.x - B.l; if (sp < 5) continue; const p = R.rr(5, Math.min(10, sp)), wc = R.rr(Math.min(6, B.w), Math.min(16, B.w));
          b = m.box(sd === 'xm' ? B.x - p : B.x + B.l, R.chance(0.6) ? B.y : B.y + B.w - wc, zl, p, wc, hh, 'cant2'); }
      }
      if (b) want--;
    }
  }

  /* =====================================================================================================
     SHELL - encapsulated buildings (14. 12. 2026, Core - shell phase; rules shell_rules.md, grammars patterns_shell_a/b.md in the dev docs)
     User: "one module style is as if clad in another style, like a building with windows encapsulated in a metal shell with fewer
     windows ... also composed of triangle modules with bevels" (reference image).
     Core (role gcore) = Classic / Navy with ribbon windows; shell (roles sh*) = another style, few windows, sharp edges, bevels; it OVERLAPS the core
     (overlap >= 0.5 m -> C++ ConvMerge merges it) and is never in the plane of the core front. Standing triangles (ribs, spikes, facets, supports) and
     lying wedges zp (V-soffit) have no storeys; wedges zm only as cheeks of the exoskeleton (top = roof of the rear block).
     All z on the 4.5 m grid. The level of a merged mass only needs to be served by the door of one member (cluster rule, bgacc.floorAccess).
     ===================================================================================================== */
  const GLASS_RE = /^gcore/, SHELL_RE = /^sh/;
  /* shell / core box - unlike box() it may overlap boxes in allow (true = all), outside the envelope it clips nothing (returns null) */
  Massing.prototype.sbox = function (x, y, z, l, w, h, role, allow, opt){
    const f = this.fr; opt = opt || {};
    x = r2(x); y = r2(y); z = r2(z); l = r2(l); w = r2(w); h = Math.round(h / FH) * FH;
    if (x < -EPS || y < -EPS || z < -EPS || x + l > f.W + EPS || y + w > f.D + EPS || z + h > f.H + EPS) return null;
    if (l < 2 - EPS || w < 2 - EPS || h < FH - EPS) return null;
    const b = {t: 'box', x: f.ox + x, y: f.oy + y, z: f.oz + z, l, w, h, role, shellM: true};
    const A = aabb(b), al = allow === true ? null : (allow || []).map(q => q.abs || q);
    for (const q of this.boxes) if ((al && !al.includes(q)) && ovl(A, aabb(q), 0.05)) return null;
    for (const q of this.tris) if (ovl(A, aabb(q), 0.05)) return null;
    if (opt.props) Object.assign(b, JSON.parse(JSON.stringify(opt.props)));
    this.boxes.push(b);
    return {t: 'box', x, y, z, l, w, h, role, abs: b};
  };
  /* standing triangle (three xmym...) or lying wedge (xmzp...): dimensions per the panel (legs >= 2 m, longer <= 4 x shorter; wedge 10-80 deg),
     does not overlap a box (except allow - the exoskeleton wedge reaches into the rear block, C++ clips it) or another triangle */
  Massing.prototype.tri = function (x, y, z, l, w, h, tri, role, allow){
    const f = this.fr;
    x = r2(x); y = r2(y); z = r2(z); l = r2(l); w = r2(w); h = r2(h);
    if (x < -EPS || y < -EPS || z < -EPS || x + l > f.W + EPS || y + w > f.D + EPS || z + h > f.H + EPS || h < 2 - EPS) return null;
    if (tri[2] === 'y'){ if (Math.min(l, w) < 2 - EPS || Math.max(l, w) > 4 * Math.min(l, w) + EPS) return null; }
    else { const dd = tri[0] === 'x' ? l : w, ang = Math.atan2(h, dd) * 180 / Math.PI; if (ang < 10.5 || ang > 79.5) return null; }
    const b = {t: 'box', tri, x: f.ox + x, y: f.oy + y, z: f.oz + z, l, w, h, role, shellM: true};
    const A = aabb(b), al = (allow || []).map(q => q.abs || q);
    for (const q of this.boxes) if (!al.includes(q) && ovl(A, aabb(q), 0.05)) return null;
    for (const q of this.tris) if (ovl(A, aabb(q), 0.05)) return null;
    this.tris.push(b);
    return b;
  };
  /* core style (glass) and shell style (metal); fixed style = both the same (contrast only by windows and color). Scrap shell: without triangles, wedges,
     bevels (C++ cannot do them); Military triangle only with one neighbor (canTri2 = Classic / Navy shell) */
  function shellStyles(R, style){
    let gl, me;
    if (style !== 'mix' && style != null && STY.includes(+style)){ gl = me = +style; }
    /* fix 14. 12. (look check): Navy / Classic shell > 60 % (user: Navy shell over a Classic core), Military less */
    else { gl = R.chance(0.5) ? 0 : 4; me = gl === 0 ? R.wpick([4, 2, 5, 0], [4, 1.2, 0.6, 1.5]) : R.wpick([0, 2, 5, 4], [4, 1.2, 0.6, 1.5]); }
    return mkSh(gl, me);
  }
  function mkSh(gl, me){ return {gl, me, canTri: me !== 5, canTri2: me === 0 || me === 4, canLie: me !== 5, canBev: me !== 5}; }
  /* mix: an archetype that needs triangles with two neighbors / wedges / bevels changes the shell style (instead of being dropped from the choice) */
  function reStyle(sh, a, R){
    const me = a.id === 'p_diamond' ? (sh.gl === 0 ? R.wpick([4, 0], [3, 1]) : R.wpick([0, 4], [3, 1])) : (sh.gl === 0 ? R.wpick([4, 2, 0], [3, 1, 1]) : R.wpick([0, 2, 4], [3, 1, 1]));
    return mkSh(sh.gl, me);
  }
  const SH_HINT = {faces: {ym: -1.2, yp: 0.5}};
  /* rear strip for circulation (glass in front stays free); fix 14. 12. (slim towers got a shell in only 60 %): even at depth 16 ... lim
     6 m stay at the back for the stair tower (otherwise circulation fits nowhere) */
  const backM = (R, D, lim) => D >= lim ? D - R.rr(6, 7) - (D >= lim + 4 && R.chance(0.6) ? 4 : 0) : D >= 16 - EPS ? D - 6 : D;   // + 4 m: room for the rear metal slab (backSlab)

  /* P1 - vertical monolith (TYPE-01 / 09 / 19): core between two slabs, spikes in front of the slabs, optional rear slab (U) */
  function pMonolith(m){
    const R = m.R, sh = m.sh, W = m.fr.W, D = m.fr.D, NL = m.NL(), sc = m.S();
    if (W < 14 || D < 12 || NL < 3) return false;
    const Du = backM(R, D, 26), narrow = Du < 16;
    const t = R.rr(narrow ? 2.5 : 3, Math.min(6, Math.max(3, W * 0.16))), o = R.pick([0.5, 1, 1, 1.5]), ex = t - o;
    const spikes = sh.canTri && !narrow && R.chance(0.7), a = spikes ? R.rr(2, Math.min(4, Math.max(2, t))) : 0;
    const p = R.pick([1, 1.5, 2, 2.5]), pb = R.chance(0.35) ? R.pick([1, 1.5, 2]) : 0;
    const cwMax = Math.min(W - 2 * ex, 20 * sc), cwMin = 6 + 2 * o; if (cwMax < cwMin) return false;
    const cw = R.rr(Math.max(cwMin, Math.min(cwMax, 9)), cwMax);
    const cdMax = Math.min(Du - a - p - pb, 22 * sc); if (cdMax < (narrow ? 6 : 8)) return false;
    const cd = R.rr(Math.min(cdMax, 10), cdMax);
    const Lx = R.rr(0, W - cw - 2 * ex), cx = Lx + ex, cy = a + p;
    const mode = R.wpick(['up', 'eq', 'down'], [2, 1.5, 1.5]);
    let nc = NL, ns = NL;
    if (mode === 'up') nc = NL - 1; else if (mode === 'down') ns = Math.max(2, NL - R.int(1, Math.min(2, NL - 2)));
    if (nc < 3) return false;
    if (!m.sbox(cx, cy, 0, cw, cd, nc * FH, 'gcore', true)) return false;
    const sw = p + cd + pb, back = !pb && R.chance(0.3) && Du - (cy + cd - o) >= 3;
    /* large bevel of slabs on the axis (slanted ends, Building 18) - not with spikes (triangle at the slab front) or with a rear slab */
    const bp = !spikes && !back ? bigBevProps(m, t, sw, ns * FH, 'y') : {noForce: true}, bp2 = bp.bev && R.chance(0.7) ? bp : (!spikes && !back ? bigBevProps(m, t, sw, ns * FH, 'y') : {noForce: true});
    if (!m.sbox(Lx, a, 0, t, sw, ns * FH, 'shell', true, {props: bp}) || !m.sbox(cx + cw - o, a, 0, t, sw, ns * FH, 'shell', true, {props: bp2})) return false;
    if (back){ const tb = R.rr(3, Math.min(5, Du - (cy + cd - o))); m.sbox(Lx, cy + cd - o, 0, cw + 2 * ex, tb, ns * FH, 'shell', true); }
    if (spikes){ const inn = R.chance(0.5);
      m.tri(Lx, 0, 0, t, a, ns * FH, inn ? 'xmyp' : 'xpyp', 'shfin');
      m.tri(cx + cw - o, 0, 0, t, a, ns * FH, inn ? 'xpyp' : 'xmyp', 'shfin'); }
    m.hint = SH_HINT;
    return true;
  }
  /* facets in the corner between the shell front (y = yf) and the sides of the spine [kx, kx + kw] (TYPE-14) */
  function facets(m, kx, kw, yf, h, xmin, xmax){
    const R = m.R, fd = Math.min(yf, R.rr(2, Math.max(2, yf))), fa = R.rr(2, 4);
    if (fd < 2 - EPS) return 0;
    let n = 0;
    if (kx - fa >= xmin - EPS && m.tri(kx - fa, yf - fd, 0, fa, fd, h, 'xpyp', 'shfin')) n++;
    if (kx + kw + fa <= xmax + EPS && m.tri(kx + kw, yf - fd, 0, fa, fd, h, 'xmyp', 'shfin')) n++;
    return n;
  }
  /* P2 - metal shell with a slot (TYPE-19 / 14): shell block through which a glazed spine passes (1 - 2), facets at the slot */
  function pSlit(m){
    const R = m.R, sh = m.sh, W = m.fr.W, D = m.fr.D, NL = m.NL(), sc = m.S();
    if (W < 18 || D < 14 || NL < 3) return false;
    const Du = backM(R, D, 28);
    const pf = R.pick([2, 2.5, 3]), two = W >= 36 && R.chance(0.35);
    const Ds = R.rr(Math.min(Du - pf - 1, 10), Math.min(Du - pf - 1, 20 * sc)); if (Ds < 9) return false;
    const pb = R.rr(1, Math.max(1, Math.min(4, Du - pf - Ds)));
    const Ws = R.rr(Math.min(W, two ? 32 : 18), Math.min(W, (two ? 44 : 32) * sc)), bx = R.rr(0, W - Ws);
    const ns = Math.max(2, NL - R.wpick([0, 1, 2], [1, 2, 1.2]));
    const kw = R.rr(6, Math.max(6, Math.min(9, Ws * (two ? 0.22 : 0.4))));
    const bpS = bigBevProps(m, Ds, Ws, ns * FH, 'x'), dS = bpS.bev ? bpS.bev.d : 0;
    if (!m.sbox(bx, pf, 0, Ws, Ds, ns * FH, 'shell', true, {props: bpS})) return false;
    const kxs = two ? [bx + r2(Ws * 0.27 - kw / 2), bx + r2(Ws * 0.73 - kw / 2)]
      : [bx + r2((Ws - kw) / 2 + R.range(-1, 1) * Math.max(0, (Ws - kw) / 2 - 7))];
    const tall = R.int(0, kxs.length - 1);
    for (let i = 0; i < kxs.length; i++)
      if (!m.sbox(kxs[i], 0, 0, kw, pf + Ds + pb, (i === tall ? NL : Math.max(ns, NL - 1)) * FH, 'gcore', true)) return false;
    /* fix 14. 12. (look check - too few triangles): facets at the slot (Classic / Navy, two neighbors) or ribs on the block front
       between spines (also Military - one neighbor, >= 1 m from the spine) */
    const fmg = bpS.bev && bpS.bev.m === 'y' ? dS : 0, fmy = bpS.bev && bpS.bev.m === 'x';
    if (sh.canTri2 && !fmy && R.chance(0.85)) for (const kx of kxs) facets(m, kx, kw, pf, ns * FH, bx + fmg, bx + Ws - fmg);
    else if (sh.canTri && R.chance(0.7)){
      // ribs outside the large-bevel zone of the block (slopes at the xm / xp ends when the block is longer in x)
      const mg = bpS.bev && bpS.bev.m === 'y' ? dS + 1 : 1;
      const a = R.pick([2, 2.5]), b = Math.min(pf, R.pick([2, 2.5, 3])), segs = []; let u = bx + mg;
      for (const kx of kxs.slice().sort((p, q) => p - q)){ segs.push([u, kx - 1]); u = kx + kw + 1; } segs.push([u, bx + Ws - mg]);
      for (const [u0, u1] of segs){ const len = u1 - u0; if (len < a + 1) continue; let n = ribCount(len, a); while (n > 1 && n * a + (n - 1) * 1.5 > len) n--;
        ribsOn(m, 'ym', pf, u0, u1, 0, ns * FH, a, b, n, true); }
    }
    m.hint = SH_HINT;
    return true;
  }
  /* P3 - V-shell (TYPE-13): slabs on the sides of the core start at height zv, below them lying wedges zp (the soffit descends to the core) */
  function pWedge(m){
    const R = m.R, sh = m.sh, W = m.fr.W, D = m.fr.D, NL = m.NL(), sc = m.S();
    if (!sh.canLie || W < 20 || D < 12 || NL < 4) return false;
    const Du = backM(R, D, 26);
    const t = R.rr(3.5, 5), o = R.pick([0.5, 1]), dd = t - o;
    const cwMax = Math.min(W - 2 * dd, 20 * sc); if (cwMax < 8) return false;
    const cw = R.rr(Math.min(cwMax, 10), cwMax), cx = R.rr(dd, W - cw - dd);
    const p = R.pick([0, 1, 1.5, 2]), pb = R.pick([0, 0, 1]);
    const cdMax = Math.min(Du - p - pb, 22 * sc); if (cdMax < 8) return false;
    const cd = R.rr(Math.min(cdMax, 10), cdMax);
    const nc = NL - (NL >= 6 && R.chance(0.35) ? 1 : 0), ns = Math.min(NL, nc + R.int(0, 1));
    const kv = R.int(1, Math.max(1, Math.min(3, nc - 3, Math.floor(5.4 * dd / FH)))), zv = kv * FH;
    if (ns - kv < 2) return false;
    if (!m.sbox(cx, p, 0, cw, cd, nc * FH, 'gcore', true)) return false;
    const sw = p + cd + pb;
    /* fix 14. 12. (look check - silhouette variety): slabs of different height (+-1 storey), the V-wedge sometimes on one side only
       (the other slab from the ground), large bevel of the slab end */
    const nsL = clamp(ns + (R.chance(0.45) ? R.pick([-1, 1]) : 0), kv + 2, NL), nsR = clamp(ns + (R.chance(0.45) ? R.pick([-1, 1]) : 0), kv + 2, NL);
    const one = R.chance(0.3) ? R.pick(['L', 'R']) : null;
    for (const sd of ['L', 'R']){
      const nsS = sd === 'L' ? nsL : nsR, z0 = one === sd ? 0 : zv, x = sd === 'L' ? cx - dd : cx + cw - o;
      const props = Object.assign(bigBevProps(m, t, sw, nsS * FH - z0, 'y'), {noBevB: true});
      if (!m.sbox(x, 0, z0, t, sw, nsS * FH - z0, 'shell', true, {props})) return false;
      if (z0 > 0 && !m.tri(sd === 'L' ? cx - dd : cx + cw, 0, 0, dd, sw, zv, sd === 'L' ? 'xpzp' : 'xmzp', 'shlie')) return false;
    }
    m.hint = SH_HINT;
    return true;
  }
  /* P4 - bracket with modules (TYPE-07 / 08): glazed tower, metal modules alternating left / right, cantilevered head with a soffit zp */
  function pCantilever(m){
    const R = m.R, sh = m.sh, W = m.fr.W, D = m.fr.D, NL = m.NL(), sc = m.S();
    if (W < 20 || D < 12 || NL < 5) return false;
    const Du = backM(R, D, 26);
    const e = R.rr(3, 5), ov = R.pick([1, 1.5]), p = R.pick([1.5, 2, 2.5]), K = R.rr(4, 7), side = R.chance(0.5) ? -1 : 1;
    const cwMax = Math.min(W - e - Math.max(e, K), 18 * sc); if (cwMax < 8) return false;
    const cw = R.rr(Math.min(cwMax, 9), cwMax);
    const cx = side < 0 ? R.rr(Math.max(e, K), W - cw - e) : R.rr(e, W - cw - Math.max(e, K));
    const cdMax = Math.min(Du - p - 1, 20 * sc); if (cdMax < 8) return false;
    const cd = R.rr(Math.min(cdMax, 10), cdMax), cy = p;
    const lantern = NL >= 7 && R.chance(0.45), hk = R.int(2, Math.max(2, Math.min(3, NL - 4)));
    const zh = (NL - hk - (lantern ? 1 : 0)) * FH; if (zh < 2 * FH) return false;
    if (!m.sbox(cx, cy, 0, cw, cd, NL * FH, 'gcore', true)) return false;
    /* the head overlaps only part of the core (0.4 - 0.65 of the width) and projects 1 m behind it: no common plane with the core (strictCheck
       treats it as a door obstacle) and the upper core storeys have a free wall - the lower head level is served by the core door (cluster rule) */
    const hin = R.rr(Math.max(4, cw * 0.4), Math.max(4, cw * 0.65));
    const hx = side < 0 ? cx - K : cx + cw - hin, hl = K + hin;
    const hw = Math.min(Du, cd + p + 1);
    const wedge = sh.canLie && R.chance(0.7);
    const hprops = wedge || !sh.canBev ? {noBevB: true, noForce: true} : {bevB: {m: 'all', d: Math.min(1.5, p - 0.5), h: 1.5}, noBevB: true, noForce: true};
    const head = m.sbox(hx, 0, zh, hl, hw, hk * FH, 'shcrown', true, {props: hprops}); if (!head) return false;
    /* module columns (2 - 3 storeys, lower bevel = groove between modules): on the opposite side from the bottom to the top of the core (roof
       continues the core roof), under the head (without a wedge) up to the head (roof covered by the head). Modules with steps / gaps would
       have free roofs without access -> a continuous column */
    const column = (sd, top, z0) => {
      const ee = sd === side ? Math.min(e, K) : e, mx = sd < 0 ? cx - ee : cx + cw - ov; let z = z0, n = 0;
      while (z + FH <= top + EPS){
        const hm = Math.min(R.int(2, 3) * FH, top - z);
        const props = z > 0 && sh.canBev ? {bevB: {m: 'all', d: 1, h: R.pick([1.5, 2])}, noBevB: true, noForce: true} : {noBevB: true, noForce: true};
        if (!m.sbox(mx, 0, z, ee + ov, cd + p - 1, hm, 'shmod', true, {props})) break;
        n++; z += hm;
      }
      return z >= top - EPS ? n : -1;
    };
    const z0 = R.pick([0, 0, FH, 2 * FH]);
    if (column(-side, NL * FH, Math.min(z0, (NL - 3) * FH)) < 0) return false;
    const colSide = !wedge && R.chance(0.6) && column(side, zh, 0) > 0;
    let hdW = 0;
    if (wedge){ const wx = side < 0 ? cx - K : cx + cw, wt = side < 0 ? 'xpzp' : 'xmzp';
      for (const hd of [2 * FH, FH]) if (zh - hd >= 0 && m.tri(wx, 0, zh - hd, K, hw, hd, wt, 'shlie')){ hdW = hd; break; } }
    /* fix 14. 12. (too few triangles): ribs on the core side under the head (under the wedge) when there is no module column there */
    if (!colSide && sh.canTri && R.chance(0.65)){ const rh = zh - hdW, a = R.pick([2, 2.5]), b = Math.min(K, R.pick([2, 2.5, 3]));
      if (rh >= 2 * FH - EPS){ const n = Math.max(2, ribCount(cd - 4, a)); ribsOn(m, side < 0 ? 'xm' : 'xp', side < 0 ? cx : cx + cw, cy + 1, cy + cd - 3, 0, rh, a, b, n, R.chance(0.6)); } }
    m.hint = SH_HINT;
    return true;
  }
  /* P5 - diamond / octagonal shell (TYPE-06 / 14). Fix 14. 12. (look check + C++): the cross around the core covered all the glass
     (glass 11 - 14 % of the facade, crown 1 storey without windows in C++ - window rows are counted from the bottom of the box). Now two variants:
     - cross: metal octagon (cross + 4 triangles in the notches) up to 55 - 70 % of the height, above it a glass crown = a SEPARATE box
       from the cross roof (own window rows), optionally two layers with a glass band (also a separate box);
     - pilasters: glass core, 4 metal corner pilasters and facets (triangles) in the pilaster / core corners on the front and sides -
       glass protrudes between the metal facets (TYPE-14) */
  function pDiamond(m){
    const R = m.R, sh = m.sh, W = m.fr.W, D = m.fr.D, NL = m.NL();
    if (!sh.canTri2 || W < 20 || D < 18 || NL < 4) return false;
    return R.chance(0.5) ? diamCross(m) : diamPil(m);
  }
  /* glass core by segments (z0, z1 in storeys): each segment a separate box - C++ counts window rows from the bottom of the box */
  function coreSegs(m, x, y, l, w, cuts){
    for (let i = 0; i + 1 < cuts.length; i++) if (cuts[i + 1] > cuts[i] && !m.sbox(x, y, cuts[i] * FH, l, w, (cuts[i + 1] - cuts[i]) * FH, 'gcore', true)) return false;
    return true;
  }
  function diamCross(m){
    const R = m.R, W = m.fr.W, D = m.fr.D, NL = m.NL(), sc = m.S();
    /* longer overhang at the back eb >= 6.5 m: terrace from which the tower / arm leads to the glass crown */
    const Du = backM(R, D, 32), e = R.rr(2.5, 4.5), eb = R.rr(6.5, 8);
    const cwMax = Math.min(W - 2 * e, 18 * sc), cdMax = Math.min(Du - e - eb, 18 * sc); if (cwMax < 9 || cdMax < 9) return false;
    const cw = R.rr(Math.min(cwMax, 10), cwMax), cd = R.chance(0.5) ? Math.max(9, Math.min(cw, cdMax)) : R.rr(Math.min(cdMax, 10), cdMax);
    const cx = R.rr(e, W - cw - e), cy = e;
    const crown = clamp(Math.round(NL * R.rr(0.3, 0.45)), 1, NL - 3), body = NL - crown;
    let tiers = [[0, body]];
    if (body >= 6 && R.chance(0.4)){ const n1 = R.int(2, body - 3); tiers = [[0, n1], [n1 + 1, body - n1 - 1]]; }
    const cuts = [0]; for (const [f0, n] of tiers){ if (f0 > cuts[cuts.length - 1]) cuts.push(f0); cuts.push(f0 + n); } cuts.push(NL);
    if (!coreSegs(m, cx, cy, cw, cd, cuts)) return false;
    for (const [f0, n] of tiers){
      const Z = f0 * FH, h = n * FH;
      /* the upper layer hangs over the glass band: the lower bevel cancels its bottom level (which only the roof below it would serve) */
      const props = Z > 0 ? {noBevB: true, noForce: true, bevB: {m: 'all', d: 1, h: 1.5}} : {noBevB: true, noForce: true};
      if (!m.sbox(cx - e, cy, Z, cw + 2 * e, cd, h, 'shell', true, {props}) || !m.sbox(cx, cy - e, Z, cw, cd + e + eb, h, 'shell', true, {props})) return false;
      m.tri(cx - e, cy - e, Z, e, e, h, 'xpyp', 'shfin'); m.tri(cx + cw, cy - e, Z, e, e, h, 'xmyp', 'shfin');
      m.tri(cx - e, cy + cd, Z, e, eb, h, 'xpym', 'shfin'); m.tri(cx + cw, cy + cd, Z, e, eb, h, 'xmym', 'shfin');
    }
    m.hint = {faces: {ym: -1, yp: 0.6}};
    return true;
  }
  function diamPil(m){
    const R = m.R, W = m.fr.W, D = m.fr.D, NL = m.NL(), sc = m.S();
    const Du = backM(R, D, 28), o = R.pick([0.5, 1]), a = R.rr(2 + o, 4.5), ex = a - o;
    const cwMax = Math.min(W - 2 * ex, 22 * sc), cdMax = Math.min(Du - 2 * ex, 20 * sc); if (cwMax < 13 || cdMax < 10) return false;
    const cw = R.rr(Math.min(cwMax, 14), cwMax), cd = R.rr(Math.min(cdMax, 11), cdMax), cx = R.rr(ex, W - cw - ex), cy = ex;
    const mode = R.wpick(['eq', 'up', 'down'], [1, 1.2, 1]);
    const nc = mode === 'up' ? NL - 1 : NL, np = mode === 'down' ? NL - R.int(1, Math.min(2, NL - 3)) : NL;
    if (nc < 3 || np < 3) return false;
    if (!m.sbox(cx, cy, 0, cw, cd, nc * FH, 'gcore', true)) return false;
    const P = [[cx - ex, cy - ex], [cx + cw - o, cy - ex], [cx - ex, cy + cd - o], [cx + cw - o, cy + cd - o]];
    for (const [x, y] of P) if (!m.sbox(x, y, 0, a, a, np * FH, 'shell', true)) return false;
    /* facets: in the pilaster / core corner, two neighbors (Classic / Navy only - canTri2); rear wall without facets (circulation) */
    const fh = Math.min(nc, np) * FH, g = ex, fL = Math.min(4 * g, (cw - 2 * o) / 2 - 3, 6), fS = Math.min(4 * g, (cd - 2 * o) / 2 - 3, 6);
    if (fL >= 2){ const f = r2(R.rr(2, fL));
      m.tri(cx + o, cy - g, 0, f, g, fh, 'xmyp', 'shfin'); m.tri(cx + cw - o - f, cy - g, 0, f, g, fh, 'xpyp', 'shfin'); }
    if (fS >= 2 && R.chance(0.8)){ const f = r2(R.rr(2, fS));
      m.tri(cx - g, cy + o, 0, g, f, fh, 'xpym', 'shfin'); m.tri(cx + cw, cy + o, 0, g, f, fh, 'xmym', 'shfin');
      if (R.chance(0.5)){ m.tri(cx - g, cy + cd - o - f, 0, g, f, fh, 'xpyp', 'shfin'); m.tri(cx + cw, cy + cd - o - f, 0, g, f, fh, 'xmyp', 'shfin'); } }
    m.hint = {faces: {ym: -1.2, yp: 0.6}};
    return true;
  }
  /* P6 - orbital needle (TYPE-20): receding shell layers, glazed spine across their front, metal spike, supports made of triangles */
  function pNeedle(m){
    const R = m.R, sh = m.sh, W = m.fr.W, D = m.fr.D, NL = m.NL(), sc = m.S();
    if (W < 18 || D < 16 || NL < 6) return false;
    const Du = backM(R, D, 30);
    let kw = R.rr(6, 8); const pf = R.pick([2, 2.5, 3]), pb = R.pick([1, 1.5, 2]);
    /* fix 14. 12. (look check: "dark stacked blocks without a spike"): slim (width <= ~H / 2), >= 3 setbacks when the height allows,
       spike with a beveled top (bevel 'all') */
    const W0 = R.rr(Math.min(W, Math.max(kw + 12, 18)), Math.min(W, 32 * sc, Math.max(kw + 12, 18, NL * FH / 2))), bx = R.rr(0, W - W0);
    if (W0 < kw + 10) return false;
    /* fix 14. 12. (final test of forced archetypes: p_needle rejected for too little glass 56x / 90 buildings): glazed core grows with
       the tower width (28 - 38 % W0) so that glass does not stay below 20 % of the facade */
    kw = r2(Math.min(W0 - 12, Math.max(kw, W0 * R.rr(0.25, 0.35))));
    const Ds = R.rr(Math.min(Du - pf - pb, 12), Math.min(Du - pf - pb, 24 * sc)); if (Ds < 12) return false;
    const spN = NL >= 9 && R.chance(0.8) ? R.int(2, 3) : 0, NT = NL - spN, nt = NT >= 7 ? R.int(3, Math.min(4, Math.floor(NT / 2))) : R.int(2, Math.max(2, Math.min(3, Math.floor(NT / 2))));
    if (NT < 2 * nt) return false;
    const hs = Array(nt).fill(2); let left = NT - 2 * nt;
    while (left > 0){ const i = R.chance(0.55) ? 0 : R.int(0, nt - 1); hs[i]++; left--; }
    const kx = bx + r2((W0 - kw) / 2);
    if (!m.sbox(kx, 0, 0, kw, pf + Ds + pb, NT * FH, 'gcore', true)) return false;
    let a = 0, f = 0, z = 0; const T = [];
    for (let i = 0; i < nt; i++){
      if (i){ a = Math.min(a + R.rr(1.5, 3), (W0 - kw - 6) / 2); f += R.rr(2, 3.5); }   // a setback does not exceed the core width + 6 m
      const x0 = bx + a, x1 = bx + W0 - a;
      if (x1 - x0 < kw + 6 || Ds - f < 8) return false;
      const t = m.sbox(x0, pf + f, z, x1 - x0, Ds - f, hs[i] * FH, 'shtier', true, {props: {noForce: true}}); if (!t) return false;
      T.push(t); z += hs[i] * FH;
    }
    if (spN){ const ys = R.rr(2, 3), ws = R.rr(6, Math.max(6, Math.min(12, pf + Ds + pb - ys - 1)));
      let props;
      if (sh.canBev && R.chance(0.75)){ const d = r2(Math.min(2.5, (Math.min(kw, ws) - 3) / 2)), hh = Math.min(spN * FH - 2 * FH, 4.5, d * 5.5);
        if (d >= 1 && hh >= 2) props = {props: {bev: {m: 'all', d, h: r2(hh)}, noBev: true}}; }
      if (props && spN * FH - props.props.bev.h < 3.2 + FH){ props = undefined; }
      m.sbox(kx, ys, NT * FH, kw, ws, spN * FH, 'shspike', true, props); }
    if (sh.canTri2 && R.chance(0.6)) facets(m, kx, kw, pf, T[0].h, T[0].x, T[0].x + T[0].l);
    if (sh.canTri2) for (let i = 1; i < T.length; i++){
      if (!R.chance(0.55)) continue;
      const sd = Math.min(2.5, T[i].x - T[i - 1].x); if (sd < 2 - EPS) continue;
      const sl = R.rr(3, Math.min(6, T[i].w - 1));
      m.tri(T[i].x - sd, T[i].y, T[i].z, sd, sl, T[i].h, 'xpym', 'shfin');
      m.tri(T[i].x + T[i].l, T[i].y, T[i].z, sd, sl, T[i].h, 'xmym', 'shfin');
    }
    m.hint = SH_HINT;
    return true;
  }
  /* P7 - low monolith / lantern (TYPE-18): wide low shell, a glazed core (1 - 2) sticks out of it, optionally across the front; ribs on the front */
  function pLow(m){
    const R = m.R, sh = m.sh, W = m.fr.W, D = m.fr.D, NL = m.NL(), sc = m.S();
    if (W < 20 || D < 16 || NL < 3) return false;
    const Du = backM(R, D, 30);
    const ns = Math.max(2, Math.min(3, NL - 1, R.int(2, 3)));
    const front = R.chance(0.4), fins = !front && sh.canTri && R.chance(0.6), sy = front ? 2.5 : fins ? 2 : 0;
    const Ws = R.rr(Math.min(W, 20), Math.min(W, 44 * sc)), Ds = R.rr(Math.min(Du - sy, 16), Math.min(Du - sy, 32 * sc));
    if (Ds < 14) return false;
    const sx = R.rr(0, W - Ws);
    if (!m.sbox(sx, sy, 0, Ws, Ds, ns * FH, 'shell', true)) return false;
    /* fix 14. 12. (C++ windows): lantern = a separate box from the shell roof (window rows from its bottom), at least 2 storeys above the
       shell when the height allows; a 1-storey one without an upper bevel. At the front (front) also the lower part in front of the shell (own box) */
    const nl = Ws >= 30 && R.chance(0.6) ? 2 : 1, seg = Ws / nl;
    let made = 0;
    for (let i = 0; i < nl; i++){
      const kl = R.rr(Math.min(8, seg - 5), Math.max(Math.min(8, seg - 5), Math.min(18, seg - 5))), kd = front ? R.rr(6, Math.max(6, Math.min(16, Ds - 3))) : R.rr(6, Math.max(6, Math.min(16, Ds - 5)));
      if (kl < 6 - EPS) continue;
      const kx = sx + i * seg + R.rr(2.5, Math.max(2.5, seg - kl - 2.5)), ky = front ? 0 : sy + R.rr(2.5, Math.max(2.5, Ds - kd - 2.5));
      const lo = Math.min(2, NL - ns), kh = ns + R.int(lo, Math.max(lo, Math.min(3, NL - ns)));
      const props = kh - ns === 1 ? {props: {noBev: true}} : undefined;
      if (front){ if (!m.sbox(kx, ky, 0, kl, sy + kd, ns * FH, 'gcore', true)) continue; }
      if (m.sbox(kx, ky, ns * FH, kl, front ? sy + kd : kd, (kh - ns) * FH, 'gcore', true, props)) made++;
    }
    if (!made) return false;
    if (fins){ const n = Math.max(2, Math.floor(Ws / 7)), a = 2;
      for (let i = 0; i < n; i++){ const x = sx + r2(1 + (Ws - 2 - a) * i / (n - 1)); m.tri(x, 0, 0, a, 2, ns * FH, i < n / 2 ? 'xmyp' : 'xpyp', 'shfin'); } }
    m.hint = SH_HINT;
    return true;
  }
  /* ribs of triangles on a wall (u0 ... u1 along the wall), b = depth, a = width at the wall, zb ... zb + h; returns the count */
  function ribsOn(m, f, at, u0, u1, zb, h, a, b, n, sym){
    let k = 0;
    for (let i = 0; i < n; i++){
      const u = n === 1 ? r2((u0 + u1 - a) / 2) : r2(u0 + (u1 - u0 - a) * i / (n - 1)), left = sym ? i < n / 2 : true;
      let r;
      if (f === 'ym') r = m.tri(u, at - b, zb, a, b, h, left ? 'xmyp' : 'xpyp', 'shfin');
      else if (f === 'yp') r = m.tri(u, at, zb, a, b, h, left ? 'xmym' : 'xpym', 'shfin');
      else if (f === 'xm') r = m.tri(at - b, u, zb, b, a, h, left ? 'xpym' : 'xpyp', 'shfin');
      else r = m.tri(at, u, zb, b, a, h, left ? 'xmym' : 'xmyp', 'shfin');
      if (r) k++;
    }
    return k;
  }
  const ribCount = (len, a) => Math.max(2, Math.min(5, Math.floor((len + 3.5) / (a + 3.5))));
  /* large upper bevel of the metal shell slab on the slab axis (Building 18: bev x d5 h7 on a Navy slab) - slanted slab ends.
     long = axis of the longer side ('y' -> m 'x' = slopes on the ym / yp walls). Only Classic / Navy / Military (C++ cannot do Scrap bevels), slab
     >= 2 storeys above the bevel (C++ bev_low: under the bevel >= 3.2 m), angle 10 - 80 deg. Returns props for sbox (always at least noForce) */
  function bigBevProps(m, t, len, h, long, force){
    const R = m.R, P = {noForce: true};
    if (!m.sh.canBev || h < 3 * FH - EPS || !R.chance(force ? 0.65 : 0.6)) return P;
    const d = r2(Math.min(5, Math.max(1.5, R.rr(0.4, 0.7) * t, len * R.rr(0.08, 0.15)))), hb = R.pick([3, 4, 4.5, 5, 6, 7]);
    const hh = Math.min(hb, h - 2 * FH, d * 5.5); if (hh < 2.5 || len - 2 * d < 1) return P;
    P.bev = {m: long === 'y' ? 'x' : 'y', d, h: r2(hh)}; P.noBev = true; m.bigBev = (m.bigBev || 0) + 1;
    return P;
  }
  /* P8 - ribs and crown (TYPE-15) or cut shield (TYPE-11: metal slices across the core, bands of glass between them) */
  function pRibs(m){
    const R = m.R, sh = m.sh, W = m.fr.W, D = m.fr.D, NL = m.NL(), sc = m.S();
    if (W < 16 || D < 14 || NL < 4) return false;
    const Du = backM(R, D, 28);
    if (sh.canTri && R.chance(0.55)){
      /* fix 14. 12. (look check): the "ribs only" variant was a bare glass tower with 2 - 4 thin ribs -> always a crown (lower
         bevel) or a metal slab on the side, ribs on >= 2 walls (front + side), >= 3 per wall, depth per core (2 - 4.5 m, above 40 m >= 3).
         Military triangle only with one neighbor (shell_rules 2.1) - under the crown it would have two (core + crown) -> Military slab */
      const crown = NL >= 6 && sh.me !== 2 && R.chance(0.6), slabSd = crown ? 0 : (R.chance(0.5) ? -1 : 1);
      const a = R.pick([2, 2.5, 3]);
      const c0 = R.pick([2.5, 3]), t = R.rr(3, 5), o = 1;
      const mxL = crown ? c0 : slabSd < 0 ? t - o : 4.5, mxR = crown ? c0 : slabSd > 0 ? t - o : 4.5, my0 = crown ? c0 : 4.5, my1 = crown ? c0 : 0;
      const cwMax = Math.min(W - mxL - mxR, 20 * sc), cdMax = Math.min(Du - my0 - my1, 20 * sc); if (cwMax < 12 || cdMax < 10) return false;
      const cw = R.rr(Math.min(cwMax, 13), cwMax), cd = R.rr(Math.min(cdMax, 11), cdMax), cx = R.rr(mxL, W - cw - mxR), cy = my0;
      const Hc = NL * FH, rh = crown ? Hc - 2 * FH : Hc;
      let b = clamp(r2(0.1 * Math.min(cw, cd)), 2, 4.5); if (Hc > 40) b = Math.max(b, 3); b = Math.min(b, crown ? c0 : 4.5, my0);
      if (!m.sbox(cx, cy, 0, cw, cd, Hc, 'gcore', true)) return false;
      if (crown){ const props = {noBevB: true, noForce: true}; if (sh.canBev) props.bevB = {m: 'all', d: Math.min(c0, 2.5), h: 3};
        if (!m.sbox(cx - c0, cy - c0, rh, cw + 2 * c0, cd + 2 * c0, 2 * FH, 'shcrown', true, {props})) return false; }
      else { const sx = slabSd < 0 ? cx - (t - o) : cx + cw - o;
        if (!m.sbox(sx, cy - R.pick([0, 1, 1.5]), 0, t, cd + R.pick([1, 1.5]), Hc, 'shell', true, {props: bigBevProps(m, t, cd, Hc, 'y', true)})) return false; }
      const sym = R.chance(0.7), fit = len => { let n = ribCount(len, a); n = Math.max(3, n); while (n > 2 && n * a + (n - 1) * 1.5 > len) n--; return n; };
      // front (no slab in the corner: rib >= 1 m from the slab) + side(s) without a slab
      const f0 = cx + (slabSd < 0 ? o + 1 : 1), f1 = cx + cw - (slabSd > 0 ? o + 1 : 1);
      let k = ribsOn(m, 'ym', cy, f0, f1, 0, rh, a, b, fit(f1 - f0), sym), walls = k >= 3 ? 1 : 0;
      for (const sd of ['xm', 'xp']){ if ((sd === 'xm' && slabSd < 0) || (sd === 'xp' && slabSd > 0)) continue;
        const n = fit(cd - 5), kk = ribsOn(m, sd, sd === 'xm' ? cx : cx + cw, cy + 1, cy + cd - 4, 0, rh, a, b, n, sym); k += kk; if (kk >= 2) walls++; }
      if (k < 4 || walls < 2) return false;
    } else {
      let n = R.int(2, 4), s = R.rr(4, 6.5), g = R.rr(3, 6.5), e = R.rr(3, 4);
      let Wk = 2 * e + n * s + (n - 1) * g;
      while (Wk > W && n > 2){ n--; Wk = 2 * e + n * s + (n - 1) * g; }
      if (Wk > W){ g = 3; s = 4; Wk = 2 * e + n * s + (n - 1) * g; } if (Wk > W) return false;
      const p = R.pick([1, 1.5, 2]), Dk = R.rr(Math.min(Du - 2 * p, 12), Math.min(Du - 2 * p, 18 * sc)); if (Dk < 10) return false;
      const up = R.chance(0.6), nk = up ? NL - 1 : NL; if (nk < 3) return false;
      const cx = R.rr(0, W - Wk);
      if (!m.sbox(cx, p, 0, Wk, Dk, nk * FH, 'gcore', true)) return false;
      for (let i = 0; i < n; i++) if (!m.sbox(cx + e + i * (s + g), 0, 0, s, Dk + 2 * p, (up ? NL : NL) * FH, 'shslice', true)) return false;
    }
    m.hint = SH_HINT;
    return true;
  }
  /* 4.5 m module columns with a bottom bevel (TYPE-12) on wall f of core C (u0 ... u1), overhang pr, overlap 1 m; no floors */
  function modCols(m, C, f, u0, u1, pr, ml, gap, stag, zTop){
    const R = m.R, n = Math.floor((u1 - u0 + gap + EPS) / (ml + gap)); if (n < 1) return 0;
    const off = r2((u1 - u0 - n * ml - (n - 1) * gap) / 2), ov = 1;
    const props = {bevB: {m: 'all', d: 0.5, h: 1.5}, noBevB: true, noForce: true, noBev: true, noRail: true, roofDep: true};
    let k = 0;
    for (let i = 0; i < n; i++){
      const u = r2(u0 + off + i * (ml + gap)), z0 = C.z + (stag === 'alt' ? (i % 2) * FH : stag === 'rand' ? R.pick([0, FH, 2 * FH]) : 0);
      for (let z = z0; z + FH <= zTop + EPS; z += FH){
        let r;
        if (f === 'ym') r = m.sbox(u, C.y - pr, z, ml, pr + ov, FH, 'shmod', [C], {props});
        else if (f === 'yp') r = m.sbox(u, C.y + C.w - ov, z, ml, pr + ov, FH, 'shmod', [C], {props});
        else if (f === 'xm') r = m.sbox(C.x - pr, u, z, pr + ov, ml, FH, 'shmod', [C], {props});
        else r = m.sbox(C.x + C.l - ov, u, z, pr + ov, ml, FH, 'shmod', [C], {props});
        if (!r) break; k++;
      }
    }
    return k;
  }
  /* P9 - module shell (TYPE-12): glazed core + columns of 4.5 m metal modules with a bottom bevel (grooves), shifted heights */
  function pModules(m){
    const R = m.R, sh = m.sh, W = m.fr.W, D = m.fr.D, NL = m.NL(), sc = m.S();
    if (!sh.canBev || W < 14 || D < 12 || NL < 3) return false;
    const Du = backM(R, D, 26), pr = R.pick([1.5, 2, 2.5]), sides = W >= 22 && R.chance(0.55), mgX = sides ? pr : 0;
    const cwMax = Math.min(W - 2 * mgX, 22 * sc), cdMax = Math.min(Du - pr, 20 * sc); if (cwMax < 10 || cdMax < 8) return false;
    const cw = R.rr(Math.min(cwMax, 10), cwMax), cd = R.rr(Math.min(cdMax, 9), cdMax), cx = R.rr(mgX, W - cw - mgX), cy = pr;
    const Hc = (NL - (NL >= 5 && R.chance(0.25) ? 1 : 0)) * FH;
    const C = m.sbox(cx, cy, 0, cw, cd, Hc, 'gcore', true); if (!C) return false;
    const ml = R.pick([3, 3.5, 4, 4.5]), gap = R.rr(3.5, 6), stag = R.pick(['none', 'alt', 'alt', 'rand']);
    let k = modCols(m, C, 'ym', cx, cx + cw, pr, ml, gap, stag, Hc);
    if (sides){ k += modCols(m, C, 'xm', cy + 1, cy + cd - 4, pr, ml, gap, stag, Hc); k += modCols(m, C, 'xp', cy + 1, cy + cd - 4, pr, ml, gap, stag, Hc); }
    if (!k) return false;
    /* sides without modules: triangle ribs over the full core height (TYPE-12 + 15); rear 4 m of the sides left free for the circulation */
    if (!sides && sh.canTri && R.chance(0.85)){ const a = R.pick([2, 2.5]), b = R.pick([2, 2.5, 3]), n = ribCount(cd - 5, a), sym = R.chance(0.6);
      ribsOn(m, 'xm', cx, cy + 1, cy + cd - 4, 0, Hc, a, b, n, sym); ribsOn(m, 'xp', cx + cw, cy + 1, cy + cd - 4, 0, Hc, a, b, n, sym); }
    m.hint = SH_HINT;
    return true;
  }
  /* P10 - stepped exoskeleton (TYPE-02): glazed terraces stacked in front of a metal rear block, slanted cheeks = lying wedges zm
     across the terrace corners; or (TYPE-16) a glazed tower with a stepped metal shell on the sides */
  function pExo(m){
    const R = m.R, sh = m.sh, W = m.fr.W, D = m.fr.D, NL = m.NL(), sc = m.S();
    if (W < 16 || D < 16 || NL < 3) return false;
    if (D >= 26 && R.chance(0.55)){
      const T = R.rr(6.5, 8.5), hsN = NL >= 9 && R.chance(0.4) ? 2 : 1, hs = hsN * FH;
      const cheeks = sh.canLie && R.chance(0.65), e = cheeks ? R.rr(1.5, 3) : R.rr(0, 2), Db = R.rr(6, 9), o = 1;
      let n = Math.min(4, Math.floor((NL - 1) / hsN));
      while (n >= 2 && (cheeks ? T : 0) + n * T + Db - o > D) n--;
      if (n < 2) return false;
      const L = R.rr(Math.min(W - 2 * e, 12), Math.min(W - 2 * e, 24 * sc)); if (L < 10) return false;
      const x0 = R.rr(0, W - L - 2 * e), y0 = cheeks ? T : 0, yb = y0 + n * T - o;
      const Hb = Math.min(NL, n * hsN + R.int(0, 1)) * FH;
      const B = m.sbox(x0, yb, 0, L + 2 * e, Db, Hb, 'shell', true, {props: cheeks ? {noForce: true} : bigBevProps(m, Db, L + 2 * e, Hb, 'x')}); if (!B) return false;
      for (let k = 0; k < n; k++) if (!m.sbox(x0 + e, y0 + k * T, k * hs, L, (n - k) * T, hs, 'gcore', true)) return false;
      if (cheeks){ const wd = r2(T * Hb / hs);
        if (wd <= yb + Db + EPS){ m.tri(x0, 0, 0, e, wd, Hb, 'ypzm', 'shlie', [B]); m.tri(x0 + e + L, 0, 0, e, wd, Hb, 'ypzm', 'shlie', [B]); } }
      m.hint = {faces: {ym: -1.5, yp: 0.6, xm: 0.2, xp: 0.2}};
      return true;
    }
    const Du = backM(R, D, 26), both = R.chance(0.6), t0 = R.rr(4.5, 6), dt = R.rr(1.5, 2), ov = 1, p = R.pick([1.5, 2, 2, 2.5, 3]);
    const cwMax = Math.min(W - (both ? 2 : 1) * (t0 - ov), 18 * sc); if (cwMax < 8) return false;
    const cw = R.rr(Math.min(cwMax, 9), cwMax), cdMax = Math.min(Du - p, 20 * sc); if (cdMax < 9) return false;
    const cd = R.rr(Math.min(cdMax, 10), cdMax);
    const left = both || R.chance(0.5), right = both || !left;
    const cx = left ? R.rr(t0 - ov, W - cw - (right ? t0 - ov : 0)) : R.rr(0, W - cw - (t0 - ov));
    if (!m.sbox(cx, p, 0, cw, cd, NL * FH, 'gcore', true)) return false;
    const nt = R.int(2, Math.max(2, Math.min(3, Math.floor(NL / 2)))), hsF = Array(nt).fill(1); let left2 = NL - nt - (R.chance(0.4) ? 1 : 0);
    while (left2 > 0){ hsF[R.int(0, nt - 1)]++; left2--; }
    for (const sd of [left ? -1 : 0, right ? 1 : 0]){ if (!sd) continue;
      let z = 0, t = t0;
      for (let j = 0; j < nt && t >= 3 - EPS; j++){ const x = sd < 0 ? cx + ov - t : cx + cw - ov;
        if (!m.sbox(x, 0, z, t, p + cd, hsF[j] * FH, 'shtier', true, {props: {noForce: true}})) break;
        z += hsF[j] * FH; t = r2(t - dt); }
    }
    /* fix 14. 12. (too few triangles): ribs on the glass between the stepped sides (one neighbor - Military too) */
    if (sh.canTri && p >= 2 - EPS && R.chance(0.6)){ const a = R.pick([2, 2.5]), u0 = cx + (left ? ov + 1 : 1), u1 = cx + cw - (right ? ov + 1 : 1), len = u1 - u0;
      let n = ribCount(len, a); while (n > 1 && n * a + (n - 1) * 1.5 > len) n--;
      if (len >= a + 1) ribsOn(m, 'ym', p, u0, u1, 0, (NL - (R.chance(0.5) ? 1 : 0)) * FH, a, Math.min(p, 3), n, true); }
    m.hint = SH_HINT;
    return true;
  }

  /* WRAP - general transformation of a finished archetype: picks the main mass (core, tower, slab, block ...), which gets glass, and around it
     a shell: slabs on 1 - 2 walls (also shorter / taller), V-slabs on wedges, triangle ribs, module columns, a crown with a bottom bevel */
  const roofFree = (m, T) => !m.boxes.some(q => q !== T && Math.abs(q.z - top(T)) < 0.05 && Math.min(q.x + q.l, T.x + T.l) - Math.max(q.x, T.x) > 0.05 && Math.min(q.y + q.w, T.y + T.w) - Math.max(q.y, T.y) > 0.05);
  const supported = (m, r, z) => z < EPS || m.boxes.some(q => Math.abs(top(q) - z) < 0.05 && q.x <= r.x + EPS && q.y <= r.y + EPS && q.x + q.l >= r.x + r.l - EPS && q.y + q.w >= r.y + r.w - EPS);
  const WOP = {
    slabs(m, T){
      const R = m.R, pair = R.chance(0.75), ax = R.chance(0.6) ? 'x' : 'y', fs = pair ? (ax === 'x' ? ['xm', 'xp'] : ['ym', 'yp']) : [R.pick(['xm', 'xp', 'ym', 'yp'])];
      const t = R.rr(3, 5), o = R.pick([0.5, 1]), p0 = R.pick([0, 1, 1.5, 2]), p1 = R.pick([0, 0, 1]);
      const hm = R.wpick(['eq', 'low', 'up'], [2, 1, 1.2]);          // fix 14. 12.: fewer equal heights (silhouette variety)
      let h = T.h; if (hm === 'low' && T.h >= 4 * FH) h = T.h - FH * R.int(1, 2); else if (hm === 'up' && roofFree(m, T)) h = T.h + FH;
      let k = 0;
      for (const f of fs){
        const z = T.z, props = bigBevProps(m, t, f[0] === 'x' ? T.w + p0 + p1 : T.l + p0 + p1, h, f[0] === 'x' ? 'y' : 'x');
        let r;
        if (f === 'xm') r = m.sbox(T.x - (t - o), T.y - p0, z, t, T.w + p0 + p1, h, 'shell', [T], {props});
        else if (f === 'xp') r = m.sbox(T.x + T.l - o, T.y - p0, z, t, T.w + p0 + p1, h, 'shell', [T], {props});
        else if (f === 'ym') r = m.sbox(T.x - p0, T.y - (t - o), z, T.l + p0 + p1, t, h, 'shell', [T], {props});
        else r = m.sbox(T.x - p0, T.y + T.w - o, z, T.l + p0 + p1, t, h, 'shell', [T], {props});
        if (r && !supported(m, r.abs, z)){ m.boxes.splice(m.boxes.indexOf(r.abs), 1); r = null; }
        if (r) k++;
      }
      return k > 0;
    },
    vslab(m, T){
      const R = m.R; if (!m.sh.canLie || T.z > EPS || T.h < 4 * FH) return false;
      const t = R.rr(3.5, 5), o = R.pick([0.5, 1]), dd = t - o, kv = R.int(1, Math.max(1, Math.min(3, Math.floor(5.4 * dd / FH), T.h / FH - 3))), zv = kv * FH;
      const props = {noBevB: true, noForce: true}; let k = 0;
      for (const f of R.chance(0.6) ? ['xm', 'xp'] : [R.pick(['xm', 'xp'])]){
        const sx = f === 'xm' ? T.x - dd : T.x + T.l - o, wx = f === 'xm' ? T.x - dd : T.x + T.l;
        const s = m.sbox(sx, T.y, zv, t, T.w, T.h - zv, 'shell', [T], {props}); if (!s) continue;
        if (!m.tri(wx, T.y, 0, dd, T.w, zv, f === 'xm' ? 'xpzp' : 'xmzp', 'shlie')){ m.boxes.splice(m.boxes.indexOf(s.abs), 1); continue; }
        k++;
      }
      return k > 0;
    },
    ribs(m, T){
      const R = m.R; if (!m.sh.canTri || !roofFree(m, T)) return false;
      /* fix 14. 12. (look check): ribs on >= 2 walls and >= 3 per wall (otherwise 2 thin ribs = a building without a shell), depth by mass */
      const a = R.pick([2, 2.5, 3]), b = clamp(r2(Math.max(R.pick([2, 2.5, 3]), 0.1 * Math.min(T.l, T.w))), 2, T.h > 40 ? 4.5 : 3.5); let k = 0, walls = 0;
      const n00 = m.tris.length;
      for (const f of R.shuffle(['ym', 'yp', 'xm', 'xp']).slice(0, R.int(2, 3))){
        const along = f[0] === 'y', at = f === 'ym' ? T.y : f === 'yp' ? T.y + T.w : f === 'xm' ? T.x : T.x + T.l;
        const u0 = (along ? T.x : T.y) + 1, u1 = (along ? T.x + T.l : T.y + T.w) - 1;     // not in a corner (ribs of adjacent walls would touch)
        const n0 = m.tris.length; let nr = Math.max(3, ribCount(u1 - u0, a)); while (nr > 2 && nr * a + (nr - 1) * 1.5 > u1 - u0) nr--;
        const k0 = k;
        k += ribsOn(m, f, at, u0, u1, T.z, T.h, a, b, nr, true);
        // a rib must stand on the ground / roof and must not touch another box (Military: triangle only next to one neighbor)
        for (let i = m.tris.length - 1; i >= n0; i--){ const q = m.tris[i], A = aabb(q);
          const touch = m.boxes.some(c => c !== T && A[0] <= c.x + c.l + 0.05 && A[3] >= c.x - 0.05 && A[1] <= c.y + c.w + 0.05 && A[4] >= c.y - 0.05 && A[2] < top(c) - 0.05 && A[5] > c.z + 0.05);
          if (touch || !supported(m, q, q.z)){ m.tris.splice(i, 1); k--; } }
        if (k - k0 >= 3) walls++;
      }
      if (walls < 2){ m.tris.splice(n00); return false; }
      return k > 0;
    },
    mods(m, T){
      const R = m.R; if (!m.sh.canBev || !roofFree(m, T)) return false;
      const ml = R.pick([3, 3.5, 4, 4.5]), gap = R.rr(2.5, 5), stag = R.pick(['none', 'alt', 'rand']), pr = R.pick([1.5, 2, 2.5]);
      let k = 0;
      for (const f of R.shuffle(['ym', 'yp', 'xm', 'xp']).slice(0, R.int(1, 2))){
        const along = f[0] === 'y', u0 = along ? T.x : T.y, u1 = along ? T.x + T.l : T.y + T.w;
        k += modCols(m, T, f, u0 + 0.5, u1 - 0.5, pr, ml, gap, stag, top(T));
      }
      return k > 0;
    },
    crown(m, T){
      const R = m.R; if (T.h < 4 * FH - EPS || !roofFree(m, T)) return false;
      for (const c of [R.rr(1.5, 3), 1.5]){
        const props = {noBevB: true, noForce: true}; if (m.sh.canBev) props.bevB = {m: 'all', d: Math.min(c, 2.5), h: 3};
        if (m.sbox(T.x - c, T.y - c, top(T) - 2 * FH, T.l + 2 * c, T.w + 2 * c, 2 * FH, 'shcrown', [T], {props})) return true;
      }
      return false;
    }
  };
  /* standing triangles: Military (shell stPl 2) only next to one neighbor (shell_rules 2.1, C++ tri_check), no triangle
     may touch another triangle (two ribs in a corner / in the middle of a short wall) - such ones are removed */
  function pruneTris(m){
    const touch = (p, q) => p.x <= q.x + q.l + 0.05 && p.x + p.l >= q.x - 0.05 && p.y <= q.y + q.w + 0.05 && p.y + p.w >= q.y - 0.05 && p.z < q.z + q.h - 0.05 && p.z + p.h > q.z + 0.05;
    for (let i = m.tris.length - 1; i >= 0; i--){
      const t = m.tris[i]; if (!BGAcc.isTriV(t)) continue;
      const nt = m.tris.some(q => q !== t && BGAcc.isTriV(q) && touch(t, q)), nb = m.boxes.filter(q => touch(t, q)).length;
      /* Military: also a triangle on a roof (the box under it = the second neighbor; tri_check mesh_in / tbeam_on) */
      if (nt || (m.sh.me === 2 && (nb > 1 || t.z > EPS))) m.tris.splice(i, 1);
    }
  }
  function wrapShell(m){
    const R = m.R;
    const C = m.boxes.filter(b => /^(core|tower\d*|slab\d|block|body|back|tet\d|tetT|zikT|support|wingL|wingR|step\d|leg|cap|cap2|back2)$/.test(b.role) && b.h >= 3 * FH - EPS && Math.min(b.l, b.w) >= 8);
    if (!C.length) return false;
    C.sort((a, b) => b.l * b.w * b.h - a.l * a.w * a.h);
    const first = R.chance(0.7) ? C[0] : R.pick(C.slice(0, 3));
    /* 14. 12. evening (user: "auto should give a shell more often and with more metal"): the wrap gradually wraps up to the 5 largest masses (slabs up to 3x per mass) until
       the shell metal reaches SHELL_MIN (on large lots one mass was not enough -> 76 % of large buildings had no shell) */
    const order = [first].concat(C.filter(c => c !== first)).slice(0, 5);
    const wrapped = [], role0 = new Map(), okOps = [];
    const enough = () => { for (const t of wrapped) t.role = 'gcore'; const mt = shellMetrics(m, true); for (const t of wrapped) t.role = role0.get(t);
      return mt.me >= SHELL_MIN.wrap * (mt.gl + mt.me) && mt.meF >= SHELL_MIN.wrapMe; };
    const MAXU = {slabs: 3, ribs: 1, vslab: 1, mods: 1, crown: 1};
    for (const T of order){
      role0.set(T, T.role); wrapped.push(T);
      const ops = R.shuffle(['slabs', 'slabs', 'slabs', 'slabs', 'vslab', 'vslab', 'ribs', 'ribs', 'ribs', 'mods', 'crown']);
      const want = T === first ? (R.chance(0.6) ? 3 : 2) : 1, used = new Map(); let done = 0;
      for (const op of ops){ if (done >= 6 || (done >= want && enough())) break; if ((used.get(op) || 0) >= MAXU[op]) continue; used.set(op, (used.get(op) || 0) + 1); if (WOP[op](m, T)){ done++; okOps.push(op); } }
      if (!done){ wrapped.pop(); role0.delete(T); }
      if (wrapped.length && enough()) break;
    }
    if (!wrapped.length) return false;
    for (const T of wrapped){ T.role = 'gcore'; T.shellM = true; }
    m.wrapOps = okOps; m.wrapN = wrapped.length;
    return true;
  }
  /* SHELL METRIC (fix 14. 12. after the look check + C++): area of exposed glass / shell metal walls (+ triangles, wedges) /
     other masses (samples 1.2 x 1.5 m, 0.1 m in front of the wall), glass boxes with an exposed wall without a single visible row of windows
     (C++ Conv_BoxDet: rows every 4 m from the bottom of the box, one row below 7.5 m height). An attempt with a shell that does not have glass >= 20 % and metal >= 20 %
     of the outer facade or has blind glass is discarded before the solver (cheap) */
  function inSolid(q, x, y, z, e){
    if (x <= q.x + e || x >= q.x + q.l - e || y <= q.y + e || y >= q.y + q.w - e || z <= q.z + e || z >= q.z + q.h - e) return false;
    if (!q.tri) return true;
    if (BGAcc.isTriV(q)) return BGAcc.inTriXY(x, y, q, e);
    const u = (x - q.x) / q.l, v = (y - q.y) / q.w, s = (z - q.z) / q.h, ax = q.tri.slice(0, 2);
    const h = ax === 'xm' ? u : ax === 'xp' ? 1 - u : ax === 'ym' ? v : 1 - v;
    return h + (q.tri.endsWith('zm') ? s : 1 - s) < 1;
  }
  function shellMetrics(m, fast){
    const S = m.boxes.concat(m.tris), A = S.map(aabb), su = fast ? 2.5 : 1.6, sz = fast ? 4.5 : 2.25;
    const nb = i => { const a = A[i], o = []; S.forEach((q, j) => { if (j !== i && A[j][0] < a[3] + 0.3 && A[j][3] > a[0] - 0.3 && A[j][1] < a[4] + 0.3 && A[j][4] > a[1] - 0.3 && A[j][2] < a[5] && A[j][5] > a[2]) o.push(q); }); return o; };
    const free = (N, x, y, z) => { for (const q of N) if (inSolid(q, x, y, z, 0.02)) return false; return true; };
    const r = {gl: 0, me: 0, oth: 0, badGl: 0, glN: 0};
    m.boxes.forEach((b, i) => {
      const N = nb(i), cls = GLASS_RE.test(b.role) ? 'gl' : SHELL_RE.test(b.role) ? 'me' : 'oth', WS = wallsOf(b);
      let e = 0;
      for (const W of WS) for (let u = W.s0 + su / 2; u < W.s1; u += su) for (let z = b.z + sz / 2; z < b.z + b.h; z += sz){
        const x = W.ax === 'x' ? W.at + W.out * 0.1 : u, y = W.ax === 'x' ? u : W.at + W.out * 0.1; if (free(N, x, y, z)) e++; }
      const area = e * su * sz; r[cls] += area;
      if (cls !== 'gl' || area < 8 || fast) return;
      r.glN++;
      // C++ window rows (window height 2.5, top bevel from bevTop to 1 m) - at least one whole row exposed
      const bb = b.bevB ? b.bevB.h : 0, bt = b.bev ? b.bev.h : (b.noBev ? 0 : 1), Hh = b.h - bb - bt, z0 = b.z + bb;
      const st = Hh >= 7.5 ? 4 : Hh, add = Math.max(0.25, (st - 2.5) / 2);
      let vis = false;
      for (let k = 0; k <= Math.floor(Hh / st) && !vis; k++){
        const za = z0 + k * st + add, zb = za + 2.5; if (zb > z0 + Hh + 1e-6) continue;
        for (const W of WS){ for (let u = W.s0 + 0.75; u < W.s1 - 0.5; u += 1){
          const x = W.ax === 'x' ? W.at + W.out * 0.1 : u, y = W.ax === 'x' ? u : W.at + W.out * 0.1;
          if (free(N, x, y, za + 0.1) && free(N, x, y, zb - 0.1)){ vis = true; break; } } if (vis) break; }
      }
      if (!vis) r.badGl++;
    });
    // triangles (hypotenuse + legs) and wedges (slope) = shell metal
    m.tris.forEach((t, k) => { const i = m.boxes.length + k, N = nb(i);
      if (BGAcc.isTriV(t)){ const [C, P1, P2] = BGAcc.triPoly(t), segs = [[C, P1], [C, P2], [P1, P2]];
        for (const [a, b] of segs){ const L = Math.hypot(b[0] - a[0], b[1] - a[1]); let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
          const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, cx = (C[0] + P1[0] + P2[0]) / 3, cy = (C[1] + P1[1] + P2[1]) / 3;
          if ((mx - cx) * nx + (my - cy) * ny < 0){ nx = -nx; ny = -ny; }
          let e = 0, n = 0;
          for (let f = 0.1; f < 1; f += 0.2) for (let z = t.z + sz / 2; z < t.z + t.h; z += sz){ n++;
            if (free(N, a[0] + (b[0] - a[0]) * f + nx * 0.1, a[1] + (b[1] - a[1]) * f + ny * 0.1, z)) e++; }
          r.me += n ? e / n * L * t.h : 0; } }
      else { const ax = t.tri[0], d = ax === 'x' ? t.l : t.w, len = ax === 'x' ? t.w : t.l; r.me += len * Math.hypot(t.h, d) * 0.7; }
    });
    r.tot = r.gl + r.me + r.oth; r.glF = r.tot ? r.gl / r.tot : 0; r.meF = r.tot ? r.me / r.tot : 0;
    return r;
  }
  const SHELL_MIN = {gl: 0.2, me: 0.2, wrap: 0.45, wrapGl: 0.15, wrapMe: 0.3};   // 14. 12. evening: wrap more metal (previously wrap 0.22, wrapMe 0.08 -> average 16-20 % metal)
  const SHELL_ARCH = [
    {id: 'p_monolith', name: 'Shell: monolith with slabs and spikes', minW: 14, minD: 12, minH: 13.5, wt: 1.3, fn: pMonolith},
    {id: 'p_slit', name: 'Shell: metal block with a glass slit', minW: 18, minD: 14, minH: 13.5, wt: 1.1, fn: pSlit},
    {id: 'p_wedge', name: 'Shell: V-slabs on a wedge', minW: 20, minD: 12, minH: 18, wt: 1, fn: pWedge},
    {id: 'p_bracket', name: 'Shell: cantilever with modules', minW: 20, minD: 12, minH: 22.5, wt: 1, fn: pCantilever},
    {id: 'p_diamond', name: 'Shell: diamond / octagon', minW: 20, minD: 22, minH: 18, wt: 1.2, fn: pDiamond},
    {id: 'p_needle', name: 'Shell: orbital needle', minW: 18, minD: 16, minH: 27, wt: 0.9, fn: pNeedle},
    {id: 'p_low', name: 'Shell: low monolith with a lantern', minW: 20, minD: 16, minH: 13.5, maxH: 31.5, wt: 0.9, fn: pLow},
    {id: 'p_ribs', name: 'Shell: ribs and crown / split gable', minW: 16, minD: 14, minH: 18, wt: 1, fn: pRibs},
    {id: 'p_modules', name: 'Shell: modular (columns of modules)', minW: 14, minD: 12, minH: 13.5, wt: 0.9, fn: pModules},
    {id: 'p_exo', name: 'Shell: stepped exoskeleton', minW: 16, minD: 16, minH: 13.5, wt: 1, fn: pExo}
  ];
  const SHELL_BY = {}; SHELL_ARCH.forEach(a => { SHELL_BY[a.id] = a; });
  /* fix 14. 12. (look check - footprint): p_* archetypes have a core of ~20 - 36 m; on a large lot (shorter side > 46 m or
     area > 2600 m2) a slim little tower would stand -> with a random pick the wrap of a mass archetype, a forced p_* is built in a sub-frame
     of 46 x 56 m (the rest of the lot free). p_low only up to H 31.5 (with a random pick) */
  const SH_LIM = {s: 46, l: 56};
  const shBig = (W, D) => Math.min(W, D) > SH_LIM.s + EPS || W * D > 2600;
  const shNeed = (a, sh) => (a.id !== 'p_diamond' || sh.canTri2) && (a.id !== 'p_wedge' || sh.canLie) && (a.id !== 'p_modules' || sh.canBev);
  const SHELL_P = 0.9;                                          // share of buildings with a shell for shell:'auto' (before failures); 14. 12. evening 0.5 -> 0.85 (user: "auto should give a shell more often")
  const shellFits = (W, D, H) => H >= 13.5 - EPS && Math.min(W, D) >= 14 - EPS;
  /* zones in front of the hypotenuse of a standing triangle (wrap + 3 m on the sides of the hypotenuse): C++ looks for a door on the hypotenuse in the rotated wrap - a platform
     or an arm end there = a door into the air (shell_rules 2.1) -> circulation must not go there */
  function triZones(xs){
    const out = [];
    for (const t of xs){ if (!BGAcc.isTriV(t)) continue;
      const xr = t.tri[1] === 'm' ? [t.x, t.x + t.l + 3] : [t.x - 3, t.x + t.l], yr = t.tri[3] === 'm' ? [t.y, t.y + t.w + 3] : [t.y - 3, t.y + t.w];
      out.push([xr[0], yr[0], t.z, xr[1], yr[1], t.z + t.h]); }
    return out;
  }
  /* fix 14. 12. (C++ oracle, door into the air on the hypotenuse): C++ looks for the surface in front of hypotenuse 'h' in the rotated hypotenuse frame - it takes the
     WRAP of the rotated rectangle of the surface (u along the hypotenuse, n outward). A long platform 1 m from the leg thus "covers" the hypotenuse front and C++ puts a door
     into the air. hypRisk = surface r at height zs satisfies the C++ door condition on the hypotenuse (near <= 0.3, reach >= 1.2, along >= 1.6) */
  function hypFrame(t){
    const [C, A, B] = BGAcc.triPoly(t), L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    let n = [-u[1], u[0]]; if ((C[0] - A[0]) * n[0] + (C[1] - A[1]) * n[1] > 0) n = [-n[0], -n[1]];
    return {A, u, n, L};
  }
  function hypRisk(r, zs, t, hf){
    if (zs < t.z - 0.3 || zs > t.z + t.h - 2.9 + 0.3) return false;
    /* C++ updoors take any surface height (not the floor grid) - e.g. the bevel heel h 7 at height 24.5 */
    hf = hf || hypFrame(t);
    let u0 = 1e9, u1 = -1e9, n0 = 1e9, n1 = -1e9;
    for (const [x, y] of [[r[0], r[1]], [r[2], r[1]], [r[0], r[3]], [r[2], r[3]]]){
      const dx = x - hf.A[0], dy = y - hf.A[1], u = dx * hf.u[0] + dy * hf.u[1], n = dx * hf.n[0] + dy * hf.n[1];
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); n0 = Math.min(n0, n); n1 = Math.max(n1, n); }
    return n0 <= 0.35 && n1 >= 1.15 && Math.min(u1, hf.L - 0.5) - Math.max(u0, 0.5) >= 1.5;
  }
  /* fix 14. 12. (C++ oracle, door into the air on the hypotenuse from the ROOF): C++ also takes the top of another box as the surface in front of the hypotenuse -
     with a bevel also the bevel heel (the body under the bevel has a top = the whole rectangle at height z + h - bev.h) and the top of a triangle (inscribed rectangle).
     The wrap of the rotated roof rectangle satisfies the door condition on the hypotenuse even though 0.6 m in front of the hypotenuse there is no roof at all
     (facets / p_slit ribs with a bevel, cluster triangles next to a neighbor's roof). */
  function roofSurfs(boxes, skip){
    const out = [];
    for (const b of boxes){ if (b === skip || b.t !== 'box' || b.form || b.turn) continue;
      if (b.bev && !b.tri){ out.push([b.z + b.h - b.bev.h, rectOf(b)]); out.push([b.z + b.h, innerTop(b)]); continue; }
      const s = BGAcc.topSurf(b); if (s) out.push([s.z, s.r]); }
    return out;
  }
  /* roof r at height zs gives C++ a door on hypotenuse t and at least one possible door spot does not have surface r 0.6 m in front of it */
  function hypRoofRisk(r, zs, t, hf){
    if (!hypRisk(r, zs, t, hf)) return false;
    hf = hf || hypFrame(t);
    let u0 = 1e9, u1 = -1e9;
    for (const [x, y] of [[r[0], r[1]], [r[2], r[1]], [r[0], r[3]], [r[2], r[3]]]){
      const u = (x - hf.A[0]) * hf.u[0] + (y - hf.A[1]) * hf.u[1]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); }
    const a = Math.max(u0, 0.5) + 0.6, b = Math.min(u1, hf.L - 0.5) - 0.6;
    for (let u = a; u <= b + 1e-6; u += Math.max(0.25, (b - a) / 12)){
      const x = hf.A[0] + hf.u[0] * u + hf.n[0] * 0.6, y = hf.A[1] + hf.u[1] * u + hf.n[1] * 0.6;
      if (!(x >= r[0] - 0.05 && x <= r[2] + 0.05 && y >= r[1] - 0.05 && y <= r[3] + 0.05)) return true; }
    return false;
  }
  /* a triangle with such a roof at level zs ends at height zs (level zs is then its top, C++ will not put a door there); if it stayed lower
     than 2 floors, it disappears */
  function hypRoofPass(boxes, tris){
    let n = 0;
    for (let i = tris.length - 1; i >= 0; i--){
      const t = tris[i]; if (!BGAcc.isTriV(t)) continue;
      const hf = hypFrame(t); let zcut = Infinity;
      for (const [zs, r] of roofSurfs(boxes.concat(tris), t)) if (zs < zcut && hypRoofRisk(r, zs, t, hf)) zcut = zs;
      if (zcut === Infinity) continue;
      n++;
      if (zcut - t.z >= 2 * FH - EPS) t.h = r2(zcut - t.z); else tris.splice(i, 1);
      i = Math.min(i + 1, tris.length);                     // again the same (lower) triangle - a different roof under the new top
    }
    return n;
  }
  /* look of glass and shell */
  function glassLook(st, R){
    const dark = R.chance(0.35), cols = st === 4 ? [0, 1, 2, 3] : st === 2 ? [9, 8, 2, 1] : [2, 3, 4, 1], c0 = R.pick(cols), hex = R.pick(['#111213', '#1c1d1f', '#2b2d30']);
    return {stPl: st, npl: dark ? plcNear(hex) : c0, plCols: dark ? [hex] : [c0], winN: R.pick([70, 85, 100, 100, 100]), winVar: false,
      winW: R.pick([75, 100, 100, 100]), winH: R.pick([2, 2.5, 2.5, 3]), plSize: R.pick([0, 0, 1]), plThick: R.pick([0, 1]), pipeD: 0};
  }
  function shellLook(st, R){
    const pal = {0: [3, 4, 5, 1], 4: [0, 1, 3, 4], 2: [9, 8, 2, 3], 5: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]}[st] || [3, 4];
    const c0 = R.pick(pal); let c1 = R.pick(pal); if (c1 === c0) c1 = pal[(pal.indexOf(c0) + 1) % pal.length];
    const L = {stPl: st, npl: c0, plCols: [c0, c1], winN: R.pick([0, 5, 10, 10, 15, 20]), plSize: R.pick([1, 2, 2]), plThick: 2};
    if (st === 5) L.plWear = R.int(3, 4); else if (R.chance(0.3)) L.plWear = R.int(1, 2);
    return L;
  }
  /* group styles for the shell: glass = sh.gl, shell = sh.me, other masses (consoles, podium ... with a wrap) one of them; sharp edges */
  function pickStylesShell(m, R){
    const sh = m.sh, {groups} = groupsOf(m.boxes);
    sh.other = R.chance(0.6) ? sh.me : sh.gl;
    groups.forEach(G => { const st = GLASS_RE.test(G.g) ? sh.gl : SHELL_RE.test(G.g) ? sh.me : sh.other; for (const b of G.boxes) b.stPl = st; });
    for (const t of m.tris) t.stPl = sh.me;
  }
  /* look after assignLook: all glass one look (strip windows), the whole shell one look (metal panels, few windows), triangles
     and wedges = shell without windows; other masses (wrap: consoles, podium ...) stay from assignLook */
  function shellLookPass(S, m, R, look){
    const sh = m.sh, glL = glassLook(sh.gl, R), shL = shellLook(sh.me, R);
    const put = (b, L) => { for (const k of BOX_KEYS) if (k !== 'rs') delete b[k]; Object.assign(b, JSON.parse(JSON.stringify(L))); };
    for (const b of S.B){
      if (GLASS_RE.test(b.role)) put(b, glL); else if (SHELL_RE.test(b.role)) put(b, shL);
      if (b.noRail) b.rail = false;
    }
    for (const t of m.tris){ put(t, shL); t.winN = 0; t.rs = R.int(1, 999); t.rail = BGAcc.isTriV(t); }
    look.winGl = R.chance(0.5) ? 'd' : look.winGl;                // dark core glass more often (reference)
  }
  /* floors of merged clusters in the solver: level component for each entry ent ({b, z}) - like BGAcc.levelComps (boxes without id) */
  function floorComps(ent, boxes, tris){
    tris = tris.filter(t => BGAcc.isTriV(t));                       // wedges are not merged
    const all = boxes.concat(tris), par = all.map((_, i) => i), f = i => par[i] === i ? i : (par[i] = f(par[i]));
    const ov1 = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);
    const xyM = (a, b) => { const ta = !!a.tri, tb = !!b.tri; if (ta && tb) return false;
      if (!ta && !tb) return ov1(a.x, a.x + a.l, b.x, b.x + b.l) > 0.02 && ov1(a.y, a.y + a.w, b.y, b.y + b.w) > 0.02;
      return ta ? BGAcc.triRectXY(a, b, 0.02) : BGAcc.triRectXY(b, a, 0.02); };
    let any = false;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++){
      const a = all[i], b = all[j]; if (ov1(a.z, a.z + a.h, b.z, b.z + b.h) <= 0.02 || !xyM(a, b)) continue;
      par[f(i)] = f(j); any = true; }
    if (!any) return null;
    const ci = new Map(); all.forEach((p, i) => ci.set(p, f(i)));
    const comp = new Array(ent.length).fill(-1), grp = new Map();
    ent.forEach((e, i) => { const k = ci.get(e.b) + '|' + Math.round(e.z * 20); if (!grp.has(k)) grp.set(k, []); grp.get(k).push(i); });
    let next = 0;
    for (const [k, idx] of grp){
      const c = +k.split('|')[0], z = ent[idx[0]].z;
      const mem = idx.map(i => ({i, p: ent[i].b}));
      for (const t of tris) if (ci.get(t) === c && t.z <= z + 0.05 && z + 2.9 <= t.z + t.h + 1e-6) mem.push({i: -1, p: t});
      const pp = mem.map((_, i) => i), g = i => pp[i] === i ? i : (pp[i] = g(pp[i]));
      for (let a = 0; a < mem.length; a++) for (let b = a + 1; b < mem.length; b++) if (xyM(mem[a].p, mem[b].p)) pp[g(a)] = g(b);
      const base = new Map();
      mem.forEach((q, a) => { if (q.i < 0) return; const r = g(a); if (!base.has(r)) base.set(r, next++); comp[q.i] = base.get(r); });
    }
    return comp;
  }
  /* triangle orientation when rotated (x <-> y) and mirrored */
  const FLIP = {m: 'p', p: 'm'};
  const rotTri = t => t[2] === 'y' ? 'x' + t[3] + 'y' + t[1] : (t[0] === 'x' ? 'y' : 'x') + t.slice(1);
  const flipTri = (t, ax) => t[2] === 'y' ? (ax === 'x' ? 'x' + FLIP[t[1]] + t.slice(2) : t.slice(0, 3) + FLIP[t[3]]) : (t[0] === ax ? t[0] + FLIP[t[1]] + t.slice(2) : t);

  const ARCH = [
    {id: 'tower', name: 'Tower with cantilevers and a head', minW: 12, minD: 12, minH: 9, wt: 1.1, fn: aTower, pod: true, parcel: true},
    {id: 'twintower', name: 'Twin towers with bands / bridges', minW: 30, minD: 18, minH: 27, wt: 1.2, fn: aTwin, pod: true, parcel: true},
    {id: 'planks', name: 'Slab towers with bridges and a crown', minW: 32, minD: 16, minH: 18, wt: 1, fn: aPlanks, pod: true, parcel: true},
    {id: 'ziggurat', name: 'Ziggurat / terraces', minW: 18, minD: 22, minH: 9, wt: 0.9, fn: aZiggurat, pod: false, parcel: true},
    {id: 'ridge', name: 'Core with a spine of modules', minW: 24, minD: 18, minH: 27, wt: 1, fn: aRidge, pod: true, parcel: true},
    {id: 'pylons', name: 'Block on pylons', minW: 40, minD: 20, minH: 27, wt: 1, fn: aPylons, pod: false},
    {id: 'lu', name: 'L / U shape with a courtyard and galleries', minW: 30, minD: 30, minH: 9, wt: 0.9, fn: aLU, pod: false},
    {id: 'tetris', name: 'Tetris of shifted boxes', minW: 16, minD: 18, minH: 13.5, wt: 1.1, fn: aTetris, pod: true, parcel: true},
    {id: 'megaframe', name: 'Megaframe (leg, beam, core / gate)', minW: 34, minD: 18, minH: 31.5, wt: 1, fn: aMegaframe, pod: true, parcel: true},
    {id: 'cluster', name: 'Cluster of towers with bridges', minW: 30, minD: 18, minH: 18, wt: 1, fn: aCluster, pod: true, parcel: true},
    {id: 'block', name: 'Massive block with a superstructure', minW: 12, minD: 12, minH: 9, wt: 0.5, fn: aBlock, pod: true, parcel: true},
    {id: 'pilotis', name: 'Box on pillars (pilotis)', minW: 12, minD: 14, minH: 13.5, wt: 0.9, fn: aPilotis, pod: true, parcel: true},
    {id: 'campus', name: 'Complex - plots with different types', minW: 50, minD: 30, minH: 13.5, wt: 0, big: 2, fn: aCampus, pod: false}
  ];
  const ARCH_BY = {}; ARCH.forEach(a => { ARCH_BY[a.id] = a; });

  /* bottom bevels on cantilevered boxes (before the solver - the bottom floor then needs no service).
     Fix 14. 12. (C++ checks / look):
     - the overhang is counted against boxes under it and against boxes it is attached to sideways; only sides free at both ends of the axis are beveled
       ('y' = walls xm / xp, 'x' = ym / yp, 'all' = all) - no notch appears on the side next to the core;
     - bevel height < 4.5 m (at 4.5 the bottom level of a vertical wall would be a C++ ground door loop), 1-floor box <= 1.5 m,
       depth <= 1/4 of the dimension (bottom >= 50 % of the width);
     - forced small bevel: a raised box whose bottom level is not served by a roof (terrace) under it - C++ would not put a door there (a platform
       in the 0.9 m strip in front of the wall blocks them), the bevel removes that level. */
  function overhangs(b, boxes){
    const ov = {xm: 0, xp: 0, ym: 0, yp: 0};
    const sup = boxes.filter(q => q !== b && Math.abs(top(q) - b.z) < 0.05 && Math.min(q.x + q.l, b.x + b.l) - Math.max(q.x, b.x) > 0.5 && Math.min(q.y + q.w, b.y + b.w) - Math.max(q.y, b.y) > 0.5);
    if (sup.length){
      let ux0 = 1e9, uy0 = 1e9, ux1 = -1e9, uy1 = -1e9;
      for (const q of sup){ ux0 = Math.min(ux0, Math.max(q.x, b.x)); uy0 = Math.min(uy0, Math.max(q.y, b.y)); ux1 = Math.max(ux1, Math.min(q.x + q.l, b.x + b.l)); uy1 = Math.max(uy1, Math.min(q.y + q.w, b.y + b.w)); }
      ov.xm = ux0 - b.x; ov.xp = b.x + b.l - ux1; ov.ym = uy0 - b.y; ov.yp = b.y + b.w - uy1;
    } else { ov.xm = ov.xp = ov.ym = ov.yp = 6; }
    // a side attached sideways to another box (in the lower part) is not beveled
    for (const W of wallsOf(b)){
      const touch = boxes.some(q => q !== b && (W.ax === 'x' ? Math.abs((W.out > 0 ? q.x : q.x + q.l) - W.at) < 0.05 && Math.min(q.y + q.w, b.y + b.w) - Math.max(q.y, b.y) > 0.5 :
        Math.abs((W.out > 0 ? q.y : q.y + q.w) - W.at) < 0.05 && Math.min(q.x + q.l, b.x + b.l) - Math.max(q.x, b.x) > 0.5) && q.z < b.z + 4.5 && top(q) > b.z + 0.05);
      if (touch) ov[W.f] = 0;
    }
    return {ov, sup: sup.length > 0};
  }
  function bevBFor(b, ov, R, force){
    const opt = [];
    const okS = f => ov[f] >= 0.5;
    if (okS('xm') && okS('xp') && okS('ym') && okS('yp')) opt.push('all', 'all');
    if (okS('xm') && okS('xp')) opt.push('y');
    if (okS('ym') && okS('yp')) opt.push('x');
    if (!opt.length && force){                       // only one side of the axis cantilevered (samples m:'y') - better a notch than a floor without a door
      if ((okS('xm') || okS('xp')) && ov.xm + ov.xp >= 1) opt.push('y');
      if ((okS('ym') || okS('yp')) && ov.ym + ov.yp >= 1) opt.push('x');
    }
    if (!opt.length) return null;
    const mm = R.pick(opt);
    const sides = mm === 'all' ? ['xm', 'xp', 'ym', 'yp'] : mm === 'y' ? ['xm', 'xp'] : ['ym', 'yp'];
    const ovMin = Math.min(...sides.filter(f => ov[f] >= 0.5).map(f => ov[f]));
    const one = b.h <= FH + EPS;
    const hs = (one ? [1, 1.5] : [1.5, 2, 3]).filter(v => v <= b.h - 2.9 - 0.5 + EPS || one);
    if (!hs.length) return null;
    const h = force ? R.pick(hs.slice(0, 2)) : R.pick(hs);
    const maxD = Math.min(mm !== 'x' ? b.l / 4 : 99, mm !== 'y' ? b.w / 4 : 99, one ? 2 : 4, Math.max(0.5, ovMin));
    let d = Math.floor(Math.min(R.pick(force ? [0.5, 1, 1.5] : [1, 1.5, 2, 3, 4]), maxD) * 2) / 2;
    if (d < 0.5) return null;
    const ang = Math.atan2(h, d) * 180 / Math.PI; if (ang < 10 || ang > 80) return null;
    return {m: mm, d, h};
  }
  function autoBevB(boxes, R){
    for (const b of boxes){
      if (b.z < EPS || b.noBevB || b.stPl === 5) continue;      // C++ does not support Scrap bevels (bare slopes, sticking-out tiles)
      const {ov} = overhangs(b, boxes);
      const sx = ov.xm >= 2 || ov.xp >= 2, sy = ov.ym >= 2 || ov.yp >= 2;
      if (!sx && !sy) continue;
      const pr = /cant|head|bandW|bridge|cap|crown|mod|beam|block/.test(b.role) ? 0.8 : 0.55;
      if (!R.chance(pr)) continue;
      const bb = bevBFor(b, ov, R, false); if (bb) b.bevB = bb;
    }
  }
  /* can the bottom level of a vertical wall (pz = z + bevB.h) be served by a roof under the box? */
  function baseByRoof(b, boxes, z){
    const walls = wallsOf(b);
    for (const q of boxes){
      if (q === b || Math.abs(top(q) - z) > 0.05) continue;
      const covered = boxes.some(c => c !== q && Math.abs(c.z - top(q)) < 0.05 && c.x <= q.x + 0.01 && c.y <= q.y + 0.01 && c.x + c.l >= q.x + q.l - 0.01 && c.y + c.w >= q.y + q.w - 0.01);
      if (covered) continue;
      for (const Wl of walls){ Wl.m = edgeR(b) + 0.5; if (doorOK(rectOf(q), Wl)) return true; }
    }
    return false;
  }
  function forceBevB(boxes, R, fixedSt){
    for (const b of boxes){
      if (b.z < EPS || b.noForce) continue;
      const pz = b.z + (b.bevB ? b.bevB.h : 0);
      if (b.bevB && Math.abs(pz - Math.round(pz / FH) * FH) > 0.3) continue;          // level pz is not a floor
      if (b.z + 2.9 > top(b) + EPS) continue;
      if (baseByRoof(b, boxes, pz)) continue;
      /* Scrap (fix 14. 12.): C++ does not support the bevel (bare slopes) -> in a mix the box group gets another style (the most common one other than Scrap, otherwise
         Classic) and a normal bevel; with a fixed Scrap style a small forced bevel stays (<= 1.5 m - otherwise the building could not be served
         and would fall back to a backup block) */
      if (b.stPl === 5 && !fixedSt){
        const cnt = {}; for (const q of boxes) if (q.stPl !== 5) cnt[q.stPl] = (cnt[q.stPl] || 0) + q.l * q.w * q.h;
        const alt = Object.keys(cnt).length ? +Object.keys(cnt).sort((p, q) => cnt[q] - cnt[p])[0] : 0, g = groupOf(b.role);
        for (const q of boxes) if (q.stPl === 5 && groupOf(q.role) === g) q.stPl = alt;
      }
      const {ov} = overhangs(b, boxes);
      const bb = bevBFor(b, ov, R, true);
      if (bb) b.bevB = bb; else b._baseRisk = true;
    }
  }

  /* =====================================================================================================
     CIRCULATION SOLVER
     ===================================================================================================== */
  /* X (shell only): {tris, zones} - triangles and wedges (circulation obstacles, exact footprint for walls) and zones in front of the hypotenuses;
     floors of merged boxes at one height = one need (cluster rule), walls with sections occupied by a neighbor (bans) */
  function Solver(boxes, W, D, H, R, P, X){
    this.X = X || null;
    this.B = boxes; this.BA = boxes.map(aabb);
    if (this.X){ for (const t of this.X.tris) this.BA.push(aabb(t)); for (const z of this.X.zones) this.BA.push(z);
      this.HF = this.X.tris.filter(t => BGAcc.isTriV(t)).map(t => ({t, hf: hypFrame(t)})); } this.W = W; this.D = D; this.H = H; this.R = R; this.P = P;
    this.circ = []; this.structs = []; this.stats = {along: 0, alongS: 0, perp: 0, gallery: 0, flight: 0, bridge: 0};
    this.topZ = Math.max(...boxes.map(top));
    this.reach = [{z: 0, r: [-1e4, -1e4, 1e4, 1e4], ground: true}];
    this.roofs = []; this.floors = []; this.byLv = new Map(); this.failed = new Set();
    for (const b of boxes){
      b._walls = wallsOf(b);
      const cpo = b.stPl === 2 ? cposts(b) : null, mm = edgeR(b) + 0.5;
      for (const Wl of b._walls){ Wl.m = mm; if (cpo) Wl.posts = cpo[Wl.f]; }
      const T = top(b), rr = rectOf(b);
      const covered = boxes.some(q => q !== b && Math.abs(q.z - T) < 0.05 && q.x <= rr[0] + 0.01 && q.y <= rr[1] + 0.01 && q.x + q.l >= rr[2] - 0.01 && q.y + q.w >= rr[3] - 0.01);
      b._roof = null;
      if (!covered){ const rf = {kind: 'roof', b, z: T, r: b.bev ? innerTop(b) : rr, ok: false}; b._roof = rf; this.roofs.push(rf); this.idx(rf); }   // large bevel from masses: roof = inner rectangle
      const bevB = b.bevB ? b.bevB.h : 0, bevT = b.bev ? b.bev.h : 0;
      for (let k = 0; ; k++){
        const z = b.z + k * FH;
        if (z + 2.9 > b.z + b.h - bevT + 1e-6) break;
        if (z < b.z + bevB - 1e-6) continue;
        let walls = b._walls.filter(Wl => this.wallFree(b, Wl, z));
        if (!walls.length) continue;                       // hidden floor
        if (this.X) walls = walls.map(Wl => this.banWall(b, Wl, z)).filter(Boolean);
        /* bottom level of a vertical wall of a raised box = C++ ground door loop: a platform in the 0.9 m strip in front of the wall blocks them,
           such a level is served only by a roof (terrace) under it */
        const pz = b.z + bevB, base = Math.abs(z - pz) < 0.25 && pz > 0.05;
        const fl = {kind: 'floor', b, z, walls, ok: false, base}; this.floors.push(fl); if (!this.X) this.idx(fl);
      }
    }
    if (this.X) this.groupFloors();
    this.propagate([this.reach[0]]);
  }
  /* shell: wall sections b at level z occupied by another box / triangle in the 0.9 m strip in front of the wall (+- 1 m like C++ occ); null = no spot */
  Solver.prototype.banWall = function (b, Wl, z){
    const bans = [], all = this.B.concat(this.X.tris);
    for (const q of all){
      if (q === b || q.z >= z + 3 - 0.05 || top(q) <= z + 0.05) continue;
      const A = aabb(q);
      const n0 = Wl.ax === 'x' ? A[0] : A[1], n1 = Wl.ax === 'x' ? A[3] : A[4];
      const s0 = Wl.out > 0 ? Wl.at - 0.05 : Wl.at - 0.9, s1 = Wl.out > 0 ? Wl.at + 0.9 : Wl.at + 0.05;     // like strictCheck (also a neighbor in the wall plane)
      if (Math.min(n1, s1) - Math.max(n0, s0) <= 0.02) continue;
      const u0 = Wl.ax === 'x' ? A[1] : A[0], u1 = Wl.ax === 'x' ? A[4] : A[3];
      if (Math.min(u1, Wl.s1) - Math.max(u0, Wl.s0) <= 0.05) continue;
      bans.push([Math.max(u0, Wl.s0) - 1.0, Math.min(u1, Wl.s1) + 1.0]);
    }
    const m = Wl.m != null ? Wl.m : 0.5;
    if (bans.length && freeLen(Wl.s0 + m + 0.7, Wl.s1 - m - 0.7, bans) < 0.6) return null;
    return Object.assign({}, Wl, {bans});
  };
  /* shell: floors at the same height of one merged cluster (overlap > 2 cm) = one need with the walls of all members */
  Solver.prototype.groupFloors = function (){
    const comp = floorComps(this.floors, this.B, this.X.tris);
    if (comp){
      const by = new Map(), nf = [];
      this.floors.forEach((n, i) => { const c = comp[i];
        if (c < 0){ nf.push(n); return; }
        if (!by.has(c)){ by.set(c, [n]); nf.push(c); } else by.get(c).push(n); });
      this.floors = nf.map(x => { if (typeof x !== 'number') return x; const L = by.get(x); if (L.length === 1) return L[0];
        return {kind: 'floor', b: L[0].b, z: L[0].z, walls: [].concat(...L.map(n => n.walls)), ok: false, base: L.every(n => n.base),
          mem: L.map(n => ({b: n.b, walls: n.walls, base: n.base}))}; });
    }
    for (const n of this.floors) this.idx(n);
  };
  /* does a surface serve floor n (C++ door)? */
  Solver.prototype.floorServed = function (n, s){
    if (!n.mem) return (!n.base || s.roof) && n.walls.some(Wl => doorOK(s.dr || s.r, Wl));
    return n.mem.some(q => (!q.base || s.roof) && q.walls.some(Wl => doorOK(s.dr || s.r, Wl)));
  };
  Solver.prototype.idx = function (n){ const k = Math.round(n.z / FH); if (!this.byLv.has(k)) this.byLv.set(k, []); this.byLv.get(k).push(n); };
  Solver.prototype.insideBox = function (x, y, z, skip){
    for (const q of this.B){ if (q === skip) continue;
      if (x > q.x + 0.02 && x < q.x + q.l - 0.02 && y > q.y + 0.02 && y < q.y + q.w - 0.02 && z > q.z + 0.02 && z < q.z + q.h - 0.02) return true; }
    if (this.X) for (const q of this.X.tris){ if (q === skip) continue;
      if (x > q.x + 0.02 && x < q.x + q.l - 0.02 && y > q.y + 0.02 && y < q.y + q.w - 0.02 && z > q.z + 0.02 && z < q.z + q.h - 0.02 &&
        (!BGAcc.isTriV(q) || BGAcc.inTriXY(x, y, q, 0.02))) return true; }
    return false;
  };
  Solver.prototype.wallFree = function (b, Wl, z){
    for (let s = Wl.s0 + 0.5; s < Wl.s1 - 0.4; s += 1){
      const px = Wl.ax === 'x' ? Wl.at + Wl.out * 0.3 : s, py = Wl.ax === 'x' ? s : Wl.at + Wl.out * 0.3;
      if (!this.insideBox(px, py, z + 1.5, b)) return true;
    }
    return false;
  };
  Solver.prototype.propagate = function (surfs){
    const q = surfs.slice(), all = surfs.slice();
    while (q.length){
      const s = q.pop();
      for (const rf of this.roofs){
        if (rf.ok || Math.abs(rf.z - s.z) > 0.45) continue;
        if (BGAcc.linked(s, rf)){ rf.ok = true; const ns = {z: rf.z, r: rf.r, roof: rf}; this.reach.push(ns); q.push(ns); all.push(ns); }
      }
    }
    for (const s of all){
      if (s.end) continue;
      const lv = this.byLv.get(Math.round(s.z / FH)); if (!lv) continue;
      for (const n of lv){ if (n.ok || n.kind !== 'floor' || Math.abs(n.z - s.z) > 0.3) continue;
        if (this.floorServed(n, s)) n.ok = true; }
    }
  };
  /* which unmet needs are served by surface s (assumption: s is reachable) */
  Solver.prototype.servedBy = function (s, out){
    const lv = this.byLv.get(Math.round(s.z / FH)); if (!lv) return;
    for (const n of lv){
      if (n.ok || out.has(n)) continue;
      if (n.kind === 'floor'){ if (!s.end && Math.abs(n.z - s.z) <= 0.3 && this.floorServed(n, s)) out.add(n); }
      else if (Math.abs(n.z - s.z) <= 0.45 && BGAcc.linked(s, n)) out.add(n);
    }
  };
  Solver.prototype.inB = function (q){ return q.x >= -EPS && q.y >= -EPS && q.x + q.l <= this.W + EPS && q.y + q.w <= this.D + EPS; };
  /* collision of a new piece with boxes and with the existing circulation (stricter than bgacc.collisions) */
  Solver.prototype.clashBox = function (p){
    const A = aabb(p), Hb = p.t === 'stair' ? headBox(p) : null;
    const BA = this.BA;
    for (let i = 0; i < BA.length; i++){
      const Bx = BA[i];
      if (Bx[0] > A[3] + 0.05 || Bx[3] < A[0] - 0.05 || Bx[1] > A[4] + 0.05 || Bx[4] < A[1] - 0.05) continue;   // performance: outside the footprint
      if (ovl(A, Bx, 0.05)) return true;
      if (Hb && ovl(Hb, Bx, 0.05)){ const t = Bx[5]; if (!(Math.abs(t - (p.z + p.h)) <= 0.45 || Math.abs(t - p.z) <= 0.45)) return true; }
      if (p.t === 'plat' && ovxy(A, Bx, 0.05) && Bx[2] >= A[5] - 0.05 && Bx[2] < A[5] + 2.0) return true;
    }
    return false;
  };
  function pairClash(a, b){
    const A = aabb(a), B = aabb(b);
    if (a.t === 'stair' && b.t === 'stair') return ovl(A, B, 0.05);
    if (a.t === 'plat' && b.t === 'plat') return Math.abs(A[5] - B[5]) < 2.0 && ovxy(A, B, 0.05);
    const s = a.t === 'stair' ? a : b, p = a.t === 'stair' ? b : a, S = a.t === 'stair' ? A : B, Pp = a.t === 'stair' ? B : A;
    if (ovl(headBox(s), Pp, 0.05)){ const t = Pp[5]; if (!(Math.abs(t - (s.z + s.h)) <= 0.45 || Math.abs(t - s.z) <= 0.45)) return true; }
    if (ovxy(S, Pp, 0.05) && Pp[5] > s.z - 0.3 && Pp[5] < s.z + s.h + 2.1) return true;
    return false;
  }
  Solver.prototype.clashCirc = function (p){
    const A = aabb(p), ext = [A[0] - 0.1, A[1] - 0.1, A[2] - 2.5, A[3] + 0.1, A[4] + 0.1, A[5] + 2.5];
    for (const st of this.structs){
      if (!ovl(ext, st.bb, 0)) continue;
      for (const q of st.pieces) if (pairClash(p, q)) return true;
    }
    return false;
  };
  Solver.prototype.clash = function (p){
    if (!this.inB(p) || p.z + (p.t === 'plat' ? PT : p.h) > this.H + EPS) return true;
    return this.clashBox(p) || this.clashCirc(p) || this.clashHyp(p);
  };
  /* surface (landing, arm end) that C++ would take as the surface in front of a triangle hypotenuse (hypRisk) */
  Solver.prototype.clashHyp = function (p){
    if (!this.HF || !this.HF.length) return false;
    const ss = p.t === 'plat' ? [[p.z + PT, rectOf(p)]] : p.t === 'stair' ? (e => [[p.z, e.b], [p.z + p.h, e.t]])(BGAcc.stairEnds(p)) : [];
    for (const {t, hf} of this.HF) for (const [z, r] of ss) if (hypRisk(r, z, t, hf)) return true;
    return false;
  };
  Solver.prototype.regionFree = function (q, z0, z1){
    const A = [q.x, q.y, z0, q.x + q.l, q.y + q.w, z1];
    for (const Bx of this.BA) if (ovl(A, Bx, 0.05)) return false;
    return true;
  };
  /* tower base: ground or a reachable roof under the whole footprint; returns {z0, zmax} */
  Solver.prototype.findBase = function (fp, Z){
    const F = [fp.x, fp.y, 0, fp.x + fp.l, fp.y + fp.w, 0];
    const obs = [];
    this.B.forEach((b, i) => { const A = this.BA[i]; if (ovxy(F, A, 0.05)) obs.push({A, b}); });
    for (let i = this.B.length; i < this.BA.length; i++){ const A = this.BA[i]; if (ovxy(F, A, 0.05)) obs.push({A}); }
    for (const st of this.structs){ if (!ovxy(F, st.bb, 0.05)) continue; for (const p of st.pieces){ const A = aabb(p); if (ovxy(F, A, 0.05)) obs.push({A, p}); } }
    const bases = [];
    for (const o of obs){ const b = o.b; if (!b || !b._roof || !b._roof.ok) continue; const r = b._roof.r;
      if (r[0] <= fp.x + EPS && r[1] <= fp.y + EPS && r[2] >= fp.x + fp.l - EPS && r[3] >= fp.y + fp.w - EPS && top(b) <= Z - FH + EPS) bases.push({z0: top(b), bb: b}); }
    bases.sort((a, b) => b.z0 - a.z0); bases.push({z0: 0, bb: null});
    for (const bs of bases){
      let lim = this.topZ + 2.1, bad = false;
      for (const o of obs){
        if (o.b && o.b === bs.bb) continue;
        if (o.A[5] <= bs.z0 + 0.05) continue;
        if (o.A[2] < bs.z0 + 0.05){ bad = true; break; }
        lim = Math.min(lim, o.A[2]);
      }
      if (bad) continue;
      const zmax = bs.z0 + FH * Math.floor((Math.min(lim - 2.1, this.topZ) - bs.z0) / FH + EPS);
      if (zmax < Z - EPS) continue;
      return {z0: bs.z0, zmax, bb: bs.bb};
    }
    return null;
  };
  /* is there a box (wall or roof edge) behind the plane (v < 0) at depth t at level F? */
  Solver.prototype.faceBehind = function (fr, u0, u1, t, F){
    const [x, y] = fr.pt((u0 + u1) / 2, -t - 0.25);
    return this.insideBox(x, y, F + 1, null) || this.insideBox(x, y, F - 0.25, null);
  };
  /* extension of the landing outward to the opposite box (gap between towers, pylons) */
  Solver.prototype.extOut = function (fr, u0, u1, v1, F){
    let best = 1e9;
    for (const q of this.B){
      const [qu0, qu1, qv0] = fr.uv(rectOf(q));
      if (qv0 < v1 - EPS || qv0 > v1 + this.P.maxOut + EPS) continue;
      if (Math.min(qu1, u1) - Math.max(qu0, u0) < 0.6) continue;
      if (!(q.z <= F + 0.05 && top(q) >= F - 0.05)) continue;
      best = Math.min(best, qv0);
    }
    if (best > 1e8 || best <= v1 + EPS) return 0;
    return this.regionFree(fr.rect(u0, u1, v1, best), F - PT, F + 2.0) ? best - v1 : 0;
  };
  /* landing at level F (u0..u1, v0..v1) with an extension inward (tIn - recessed wall) and outward (outFrom); null = collision */
  Solver.prototype.landing = function (fr, u0, u1, v0, v1, F, tIn, outOK){
    let ei = 0, eo = 0;
    if (tIn > 0 && v0 === 0){ const reg = fr.rect(u0, u1, -tIn, 0); if (this.regionFree(reg, F - PT, F + 2.0) && this.faceBehind(fr, u0, u1, tIn, F)) ei = tIn; }
    if (outOK) eo = this.extOut(fr, u0, u1, v1, F);
    const tries = (ei || eo) ? [[ei, eo], [0, 0]] : [[0, 0]];
    for (const [a, b] of tries){ const p = mkPlat(fr.rect(u0, u1, v0 - a, v1 + b), F); if (!this.clash(p)) return p; }
    return null;
  };
  /* performance: the highest unserved need of a box in the strip in front of the tower plane (u0 ... u1, v0 ... v1) - the tower need not go higher */
  Solver.prototype.relTop = function (fr, u0, u1, v0, v1){
    let z = -1;
    for (const L of [this.floors, this.roofs]) for (const n of L){
      if (n.ok || n.z <= z) continue;
      const hit = q => { const [bu0, bu1, bv0, bv1] = fr.uv(rectOf(q.b));
        return !(bv1 < v0 - EPS || bv0 > v1 + EPS || Math.min(bu1, u1) - Math.max(bu0, u0) <= 0); };
      if (n.mem ? !n.mem.some(hit) : !hit(n)) continue;
      z = n.z;
    }
    return z;
  };

  /* candidates: tower along the wall (double + single with both parities) */
  Solver.prototype.candAlong = function (need, Wl, fr, t, seg0, seg1, minOv, out){
    const P = this.P, Ld = P.Ld, L1 = P.lanes[0], L2 = P.lanes[1];
    const as = sampleRange(seg0 - 3 + minOv, seg1 - minOv, this.H > 60 ? P.nS - 2 : this.H > 35 ? P.nS - 1 : P.nS, this.R), ss = [];   // performance: fewer positions for tall buildings
    for (const a of as){ ss.push(a); ss.push(a - 9); }
    ss.push(r2(Wl.s0), r2(Wl.s1 - 12));                    // tower flush with the end of the wall (narrow wraps: the only position that fits)
    for (const s of Array.from(new Set(ss))){
      const fp = fr.rect(s, s + 12, 0, Ld); if (!this.inB(fp)) continue;
      const base = this.findBase(fp, need.z); if (!base) continue;
      const zt = this.relTop(fr, s - 1, s + 13, -t - 1, Ld + P.maxOut + 0.5);
      const n = Math.min(Math.round((base.zmax - base.z0) / FH), Math.max(0, Math.ceil((zt - base.z0) / FH - EPS)));
      const fl = [], ld = [null];
      let okUp = n;                                         // arms are in the footprint -> collisions only with the circulation
      for (let k = 0; k < n; k++){
        const z = base.z0 + k * FH;
        const a = mkStair(fr.rect(s + 3, s + 9, L1[0], L1[1]), z, fr.dirU(1)), b = mkStair(fr.rect(s + 3, s + 9, L2[0], L2[1]), z, fr.dirU(-1));
        fl.push([this.clashCirc(a) || this.clashHyp(a) ? null : a, this.clashCirc(b) || this.clashHyp(b) ? null : b]);
      }
      /* Military wall (mullions): landings 1 m wider outward from the tower so the door fits between the mullion and the arm */
      const xa = Wl.posts && Wl.posts.length ? 1 : 0;
      for (let k = 1; k <= n; k++){
        const F = base.z0 + k * FH;
        let xA = xa, xB = xa;
        let A = this.landing(fr, s - xA, s + 3, 0, Ld, F, t, true); if (!A && xA){ xA = 0; A = this.landing(fr, s, s + 3, 0, Ld, F, t, true); }
        let B = this.landing(fr, s + 9, s + 12 + xB, 0, Ld, F, t, true); if (!B && xB){ xB = 0; B = this.landing(fr, s + 9, s + 12, 0, Ld, F, t, true); }
        // arm of lane 1 (u s+3 ... s+9) lies in the 0.9 m strip in front of the wall - C++ forbids doors in (s+2; s+10)
        const drOf = (L, u0, u1) => { const [, , v0, v1] = fr.uv(rectOf(L)), q = fr.rect(u0, u1, v0, v1); return [q.x, q.y, q.x + q.l, q.y + q.w]; };
        if (A) A._dr = drOf(A, s - xA, s + 2.7);
        if (B) B._dr = drOf(B, s + 9.3, s + 12 + xB);
        const sA = new Set(), sB = new Set(); if (A) surfOf(A).forEach(x => this.servedBy(x, sA)); if (B) surfOf(B).forEach(x => this.servedBy(x, sB));
        ld.push({A, B, sA, sB});
      }
      // double
      const variants = [{kind: 'D'}, {kind: 'S', p: 0}, {kind: 'S', p: 1}];
      for (const v of variants){
        const pieces = [], served = new Set(); let lastUse = 0, cut = n;
        const steps = [];
        for (let k = 0; k < n; k++){
          let st;
          if (v.kind === 'D') st = {f: [fl[k][0], fl[k][1]], l: [ld[k + 1].A, ld[k + 1].B], s: [ld[k + 1].sA, ld[k + 1].sB]};
          else { const up = (k + v.p) % 2 === 0; st = {f: [up ? fl[k][0] : fl[k][1]], l: [up ? ld[k + 1].B : ld[k + 1].A], s: [up ? ld[k + 1].sB : ld[k + 1].sA]}; }
          if (st.f.some(x => !x) || st.l.some(x => !x)){ cut = k; break; }
          steps.push(st);
          if (st.s.some(x => x.size)) lastUse = k + 1;
        }
        if (!lastUse) continue;
        for (let k = 0; k < Math.min(lastUse, cut); k++){
          const st = steps[k];
          /* check: the double tower ended on the top floor with the second arm too onto a landing that leads nowhere - on the last
             floor only the lane whose landing serves something stays (arm f[0] leads to landing l[1], f[1] to l[0]) */
          if (v.kind === 'D' && k === lastUse - 1){
            if (!st.s[0].size){ pieces.push(st.f[0], st.l[1]); st.s[1].forEach(x => served.add(x)); continue; }
            if (!st.s[1].size){ pieces.push(st.f[1], st.l[0]); st.s[0].forEach(x => served.add(x)); continue; }
          }
          st.f.forEach(x => pieces.push(x)); st.l.forEach(x => pieces.push(x)); st.s.forEach(S => S.forEach(x => served.add(x))); }
        if (!served.has(need)) continue;
        out.push({type: v.kind === 'D' ? 'along' : 'alongS', pieces, served, face: Wl.f, bias: (v.kind === 'S' ? P.sglB : 0) + (P.faceB[Wl.f] || 0) + (t > 0 ? 0.1 : 0) - glassPen(Wl, P)});
      }
    }
  };
  /* candidates: perpendicular tower (arms perpendicular to the wall, landing by the wall on each floor) */
  Solver.prototype.candPerp = function (need, Wl, fr, t, seg0, seg1, minOv, out){
    const P = this.P;
    const ss = sampleRange(seg0 - 6 + minOv, seg1 - minOv, Math.max(3, P.nS - (this.H > 60 ? 3 : 2)), this.R);
    ss.push(r2(Wl.s0), r2(Wl.s1 - 6));
    for (const s of ss){
      const fp = fr.rect(s, s + 6, 0, 12); if (!this.inB(fp)) continue;
      const base = this.findBase(fp, need.z); if (!base) continue;
      const zt = this.relTop(fr, s - 1, s + 7, -t - 1, 12 + P.maxOut + 0.5);
      const n = Math.min(Math.round((base.zmax - base.z0) / FH), Math.max(0, Math.ceil((zt - base.z0) / FH - EPS)));
      const pieces = [], served = new Set(); let lastUse = 0; const steps = [];
      for (let k = 0; k < n; k++){
        const z = base.z0 + k * FH, F = z + FH;
        const a = mkStair(fr.rect(s + 0.5, s + 2.5, 3, 9), z, fr.dirV(1)), b = mkStair(fr.rect(s + 3.5, s + 5.5, 3, 9), z, fr.dirV(-1));
        if (this.clashCirc(a) || this.clashCirc(b) || this.clashHyp(a) || this.clashHyp(b)) break;
        const NLd = this.landing(fr, s, s + 6, 0, 3, F, t, false), FLd = this.landing(fr, s, s + 6, 9, 12, F, 0, true);
        if (!NLd || !FLd) break;
        const SN = new Set(), SF = new Set(); surfOf(NLd).forEach(x => this.servedBy(x, SN)); surfOf(FLd).forEach(x => this.servedBy(x, SF));
        steps.push({p: [a, b, NLd, FLd], SN, SF}); if (SN.size || SF.size) lastUse = k + 1;
      }
      if (!lastUse) continue;
      for (let k = 0; k < lastUse; k++){
        const st = steps[k];
        // last floor: arm a (from the wall) leads to the far landing FLd, arm b to the landing by the wall NLd - skip the blind lane
        if (k === lastUse - 1 && !st.SF.size){ pieces.push(st.p[1], st.p[2]); st.SN.forEach(x => served.add(x)); continue; }
        if (k === lastUse - 1 && !st.SN.size){ pieces.push(st.p[0], st.p[3]); st.SF.forEach(x => served.add(x)); continue; }
        st.p.forEach(x => pieces.push(x)); st.SN.forEach(x => served.add(x)); st.SF.forEach(x => served.add(x)); }
      if (!served.has(need)) continue;
      out.push({type: 'perp', pieces, served, face: Wl.f, bias: P.perpB + (P.faceB[Wl.f] || 0) * 0.5 - glassPen(Wl, P)});
    }
  };
  /* candidates: gallery along the wall plane from a reachable surface at the same level */
  Solver.prototype.candGal = function (need, Wl, seg0, seg1, minOv, out){
    const P = this.P, g = P.galD, fr = frame(Wl.f, Wl.at), Z = need.z;
    for (const S of this.reach){
      if (S.ground || S.end || Math.abs(S.z - Z) > 0.01) continue;
      const [su0, su1, sv0, sv1] = fr.uv(S.r);
      const inStrip = Math.min(sv1, g) - Math.max(sv0, 0) >= 0.6, behind = Math.abs(sv1) <= 0.05;
      if (!inStrip && !behind) continue;
      const opts = [];
      if (inStrip){
        if (su1 <= seg1 - minOv + EPS && su1 <= seg0 + 0.5){ const a = su1; opts.push([a, Math.max(a + 1, seg0 + minOv)], [a, Math.max(a + 1, Wl.s1)]); }
        if (su0 >= seg0 + minOv - EPS && su0 >= seg1 - 0.5){ const b = su0; opts.push([Math.min(b - 1, seg1 - minOv), b], [Math.min(b - 1, Wl.s0), b]); }
      } else {
        if (su1 <= seg0 + minOv){ const a = Math.max(su0, su1 - 2); opts.push([a, Math.max(a + 1, seg0 + minOv)], [a, Math.max(a + 1, Wl.s1)]); }
        else if (su0 >= seg1 - minOv){ const b = Math.min(su1, su0 + 2); opts.push([Math.min(b - 1, seg1 - minOv), b], [Math.min(b - 1, Wl.s0), b]); }
        else { const a = Math.max(su0, seg0), b = Math.min(su1, seg1); if (b - a >= Math.max(minOv, 0.6)) opts.push([a, b], [Math.min(a, Wl.s0), Math.max(b, Wl.s1)]); }
      }
      for (let [a, b] of opts){
        a = Math.floor(a * 2 + EPS) / 2; b = Math.ceil(b * 2 - EPS) / 2;
        if (b - a < 1 || b - a > 48) continue;
        const k = Math.ceil((b - a) / 24 - EPS), pieces = []; let ok = true;
        for (let i = 0; i < k; i++){
          const c0 = i === 0 ? a : r2(a + (b - a) * i / k), c1 = i === k - 1 ? b : r2(a + (b - a) * (i + 1) / k);
          const p = mkPlat(fr.rect(c0, c1, 0, g), Z); if (this.clash(p)){ ok = false; break; } pieces.push(p);
        }
        if (!ok) continue;
        const served = new Set(); pieces.forEach(p => surfOf(p).forEach(x => this.servedBy(x, served)));
        if (!served.has(need)) continue;
        out.push({type: 'gallery', pieces, served, bias: P.galB});
      }
    }
  };
  /* candidates: arm roof -> roof / ground -> roof (perpendicular to the wall, top at the roof edge) */
  Solver.prototype.candFlight = function (need, Wl, out){
    const fr = frame(Wl.f, Wl.at), Zl = need.z - FH;
    for (const S of this.reach){
      if (S.end || Math.abs(S.z - Zl) > 0.01 || !(S.ground || S.roof)) continue;
      const [su0, su1, sv0, sv1] = fr.uv(S.r);
      if (sv0 > EPS || sv1 < 6.5 - EPS) continue;
      const as = sampleRange(Math.max(Wl.s0 + 0.5, su0), Math.min(Wl.s1 - 0.5, su1) - 2, 4, this.R);
      for (const a of as){
        const p = mkStair(fr.rect(a, a + 2, 0, 6), Zl, fr.dirV(-1));
        if (this.clash(p)) continue;
        const served = new Set(); surfOf(p).forEach(x => this.servedBy(x, served));
        if (!served.has(need)) continue;
        out.push({type: 'flight', pieces: [p], served, bias: this.P.flB});
      }
    }
  };
  /* candidates: footbridge across a gap to a reachable surface at the same level */
  Solver.prototype.candBridge = function (need, Wl, seg0, seg1, minOv, out){
    const fr = frame(Wl.f, Wl.at), Z = need.z, bw0 = this.P.bridgeW;
    for (const S of this.reach){
      if (S.ground || S.end || Math.abs(S.z - Z) > 0.01) continue;
      const [su0, su1, sv0] = fr.uv(S.r);
      if (sv0 < 0.5 || sv0 > 16) continue;
      const o0 = Math.max(su0, seg0), o1 = Math.min(su1, seg1); if (o1 - o0 < Math.max(minOv, 0.6) + 0.5) continue;
      const bw = Math.min(bw0, Math.floor((o1 - o0) * 2) / 2); if (bw < Math.max(minOv, 0.6)) continue;
      const a = r2((o0 + o1) / 2 - bw / 2);
      const p = mkPlat(fr.rect(a, a + bw, 0, sv0), Z); if (this.clash(p)) continue;
      const served = new Set(); surfOf(p).forEach(x => this.servedBy(x, served));
      if (!served.has(need)) continue;
      out.push({type: 'bridge', pieces: [p], served, bias: this.P.brB});
    }
  };
  Solver.prototype.cands = function (need){
    const out = [], b = need.b, isRoof = need.kind === 'roof';
    const walls = isRoof ? b._walls : need.walls, minOv = isRoof ? 0.6 : 1.6;
    for (const Wl of walls){
      const seg0 = isRoof ? Wl.s0 : Wl.s0 + 0.5, seg1 = isRoof ? Wl.s1 : Wl.s1 - 0.5;
      if (seg1 - seg0 < minOv) continue;
      this.candGal(need, Wl, seg0, seg1, minOv, out);
      this.candBridge(need, Wl, seg0, seg1, minOv, out);
      if (isRoof) this.candFlight(need, Wl, out);
      // planes: own wall + recessed ones (a lower box is in front of the wall - landings extend above it toward the wall)
      const planes = [0];
      for (const q of this.B){
        if (q === Wl.b || top(q) > need.z - FH + EPS) continue;
        const qa = wallsOf(q).find(x => x.f === Wl.f), t = (qa.at - Wl.at) * Wl.out;
        if (t < 1 - EPS || t > this.P.maxExt + EPS) continue;
        if (Math.min(qa.s1, seg1) - Math.max(qa.s0, seg0) < 3) continue;
        if (!planes.includes(t)) planes.push(t);
      }
      for (const t of planes.slice(0, 3)){
        const fr = frame(Wl.f, Wl.at + Wl.out * t);
        this.candAlong(need, Wl, fr, t, seg0, seg1, minOv, out);
        this.candPerp(need, Wl, fr, t, seg0, seg1, minOv, out);
      }
    }
    return out;
  };
  /* shell (fix 14. 12., look check): stair tower preferably next to the metal shell rather than in front of the core glass (59 % of arms at glass) -
     the cluster rule allows serving a core floor by a door through the shell */
  function glassPen(Wl, P){ return P.glassC && Wl.b && GLASS_RE.test(Wl.b.role) ? P.glassC : 0; }
  Solver.prototype.score = function (c){
    let f = 0, r = 0; c.served.forEach(n => { if (n.kind === 'floor') f++; else r++; });
    /* cost of a new stair tower (look check: 6 arms per box versus 0.7 - 1.6 in samples) - galleries, footbridges and roof -> roof arms
       from existing towers take precedence */
    const tw = c.type === 'along' || c.type === 'alongS' || c.type === 'perp' ? this.P.towerC : 0;
    return f + 1.3 * r - this.P.cost * c.pieces.length - tw + (c.bias || 0) + this.R.f() * this.P.jit;
  };
  Solver.prototype.place = function (c){
    let bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; const surfs = [];
    for (const p of c.pieces){
      const A = aabb(p); for (let i = 0; i < 3; i++){ bb[i] = Math.min(bb[i], A[i]); bb[i + 3] = Math.max(bb[i + 3], A[i + 3]); }
      this.circ.push(p); surfOf(p).forEach(s => { this.reach.push(s); surfs.push(s); });
    }
    bb[5] += 2.2;
    this.structs.push({bb, pieces: c.pieces, type: c.type});
    this.stats[c.type] = (this.stats[c.type] || 0) + 1;
    this.propagate(surfs);
  };
  Solver.prototype.nextNeed = function (){
    let best = null;
    const better = (a, b) => !b || a.z < b.z - EPS || (Math.abs(a.z - b.z) < EPS && a.kind === 'roof' && b.kind !== 'roof');
    for (const n of this.roofs) if (!n.ok && !this.failed.has(n) && better(n, best)) best = n;
    for (const n of this.floors) if (!n.ok && !this.failed.has(n) && better(n, best)) best = n;
    return best;
  };
  Solver.prototype.run = function (){
    for (let it = 0; it < 90; it++){
      const need = this.nextNeed(); if (!need) break;
      const cs = this.cands(need);
      if (!cs.length){ this.failed.add(need); if (this.failed.size > this.P.maxFail) return false; continue; }
      let best = null, bs = -1e9; for (const c of cs){ const s = this.score(c); if (s > bs){ bs = s; best = c; } }
      this.place(best);
      if (!need.ok) this.failed.add(need);
    }
    return !this.roofs.some(n => !n.ok) && !this.floors.some(n => !n.ok);
  };

  /* removal of dead ends after the solver: a platform with <= 1 link without a door and without a roof, an arm with a free end - repeatedly
     (top of a double / perpendicular tower: after skipping one lane the second spiral could end in a blind landing one floor lower) */
  Solver.prototype.prune = function (){
    const fixed = [{z: 0, r: [-1e4, -1e4, 1e4, 1e4]}].concat(this.roofs.map(rf => ({z: rf.z, r: rf.r})));
    const door = s => this.floors.some(n => Math.abs(n.z - s.z) <= 0.3 && n.walls.some(Wl => doorOK(s.r, Wl)));
    for (let it = 0; it < 30; it++){
      const surf = [];
      for (const p of this.circ){ if (p.t === 'plat') surf.push({z: p.z + PT, r: rectOf(p), p}); else { const e = BGAcc.stairEnds(p); surf.push({z: p.z, r: e.b, p}, {z: p.z + p.h, r: e.t, p}); } }
      const deg = s => { let d = 0; for (const q of surf) if (q.p !== s.p && BGAcc.linked(s, q)) d++; for (const f of fixed) if (BGAcc.linked(s, f)) d++; return d; };
      const keep = [];
      for (const p of this.circ){
        let dead;
        if (p.t === 'plat'){ const s = {z: p.z + PT, r: rectOf(p), p}; dead = deg(s) <= 1 && !door(s); }
        else { const e = BGAcc.stairEnds(p); dead = !deg({z: p.z + p.h, r: e.t, p}) || !deg({z: p.z, r: e.b, p}); }
        if (!dead) keep.push(p);
      }
      if (keep.length === this.circ.length) break;
      this.circ = keep;
    }
  };

  /* =====================================================================================================
     LOOK
     ===================================================================================================== */
  /* inner roof rectangle with a top bevel (C++ bev_prep: roof and railing only of the inner box) */
  function innerTop(b, bev){
    bev = bev || b.bev; if (!bev) return rectOf(b);
    const sx = bev.m !== 'x', sy = bev.m !== 'y';
    return [b.x + (sx ? bev.d : 0), b.y + (sy ? bev.d : 0), b.x + b.l - (sx ? bev.d : 0), b.y + b.w - (sy ? bev.d : 0)];
  }
  /* top bevels only where all links remain after trimming the roof to the inner rectangle (platform, arm end, roof at the same
     height, neighbor's door for which the roof is the floor) and nothing stands on the roof in the bevel zone. Bevel height <= 1.5 m so the
     highest (served) floor does not disappear; with a bottom bevel >= 2.9 m of vertical wall remains. */
  function bevTop(S, R, dens){
    const circ = S.circ, surfs = [];
    for (const p of circ) for (const sf of surfOf(p)) surfs.push(sf);
    const roofRect = new Map();
    for (const b of S.B) if (b._roof) roofRect.set(b, b.bev ? innerTop(b) : rectOf(b));
    const triTops = S.X ? S.X.tris.filter(t => BGAcc.isTriV(t)).map(t => ({z: top(t), r: BGAcc.triTopRect(t)})) : [];
    for (const b of S.B){
      if (!b._roof || b.noBev || b.bev || b.stPl === 5) continue;   // Scrap without bevels; the mass bevel (large shell bevel) stays
      const T = top(b);
      if (!R.chance(0.35 + 0.35 * dens)) continue;
      const bb = b.bevB ? b.bevB.h : 0;
      const hMax = Math.min(1.5, bb ? b.h - bb - 2.9 : b.h - 0.5);
      const hs = [1, 1.5].filter(v => v <= hMax + EPS); if (!hs.length) continue;
      let h = R.pick(hs); const d = R.pick([1, 1.5, 2, 2.5, 3]);
      /* fix 14. 12. (C++ Conv_BoxDet bev_low): a box under a bevel (bevm) lower than 3.2 m gets no door on the ground - bevel height so
         that >= 3.2 m of vertical wall remains (4.5 m box: bevel 1 m instead of 1.5); random draws stay the same */
      const hOk = hs.filter(v => b.h - bb - v >= 3.2 - EPS), lowBev = !hOk.length;
      if (!hOk.includes(h) && hOk.length) h = hOk[hOk.length - 1];
      const ang = Math.atan2(h, d) * 180 / Math.PI; if (ang < 10 || ang > 80) continue;
      const full = {z: T, r: rectOf(b)};
      // what on the roof is connected (stays after trimming?)
      const links = surfs.filter(sf => Math.abs(sf.z - T) <= 0.45 && BGAcc.linked(sf, full));
      const roofs = S.B.filter(q => q !== b && q._roof && Math.abs(top(q) - T) <= 0.45 && BGAcc.linked({z: top(q), r: roofRect.get(q)}, full));
      const flo = S.floors.filter(n => Math.abs(n.z - T) <= 0.3 && n.walls.some(Wl => Wl.b !== b && doorOK(full.r, Wl)));
      const tts = triTops.filter(sf => Math.abs(sf.z - T) <= 0.45 && BGAcc.linked(sf, full));
      const stand = S.B.filter(q => q !== b && Math.abs(q.z - T) < 0.05 && Math.min(q.x + q.l, b.x + b.l) - Math.max(q.x, b.x) > 0.05 && Math.min(q.y + q.w, b.y + b.w) - Math.max(q.y, b.y) > 0.05);
      const legsOn = circ.filter(p => p.t === 'plat' && p.z > T && legPts(p).some(([x, y]) => x >= b.x - EPS && x <= b.x + b.l + EPS && y >= b.y - EPS && y <= b.y + b.w + EPS));
      /* fix 14. 12. (tri_check mesh_in): the side touched by a standing triangle reaching into the bevel zone stays vertical (the triangle
         model would stick out through the slope); a touch within d of the corner also forbids the perpendicular side. A triangle standing on a roof = like a box on a roof */
      const banS = new Set();
      if (S.X) for (const t of S.X.tris){ if (!BGAcc.isTriV(t)) continue;
        if (Math.abs(t.z - T) < 0.05 && Math.min(t.x + t.l, b.x + b.l) - Math.max(t.x, b.x) > 0.05 && Math.min(t.y + t.w, b.y + b.w) - Math.max(t.y, b.y) > 0.05){ stand.push(t); continue; }
        if (top(t) <= T - h - 0.05 + EPS || t.z >= T - 0.05) continue;
        const oy = Math.min(t.y + t.w, b.y + b.w) - Math.max(t.y, b.y), ox = Math.min(t.x + t.l, b.x + b.l) - Math.max(t.x, b.x);
        const corner = (a0, a1, s0, s1) => Math.max(a0, s0) < s0 + d + 0.05 ? 'lo' : Math.min(a1, s1) > s1 - d - 0.05 ? 'hi' : null;
        if (oy > 0.05 && (Math.abs(t.x + t.l - b.x) < 0.05 || Math.abs(t.x - b.x - b.l) < 0.05)){ banS.add(Math.abs(t.x + t.l - b.x) < 0.05 ? 'xm' : 'xp');
          const c = corner(t.y, t.y + t.w, b.y, b.y + b.w); if (c) banS.add(c === 'lo' ? 'ym' : 'yp'); }
        if (ox > 0.05 && (Math.abs(t.y + t.w - b.y) < 0.05 || Math.abs(t.y - b.y - b.w) < 0.05)){ banS.add(Math.abs(t.y + t.w - b.y) < 0.05 ? 'ym' : 'yp');
          const c = corner(t.x, t.x + t.l, b.x, b.x + b.l); if (c) banS.add(c === 'lo' ? 'xm' : 'xp'); }
      }
      const sidesOf = mm => mm === 'all' ? ['xm', 'xp', 'ym', 'yp'] : mm === 'y' ? ['xm', 'xp'] : ['ym', 'yp'];
      const opts = R.shuffle(['all', 'x', 'y', 'x', 'y']);
      if (lowBev) continue;
      for (const mm of opts){
        if ((mm !== 'x' && b.l - 2 * d < 1) || (mm !== 'y' && b.w - 2 * d < 1)) continue;
        if (banS.size && sidesOf(mm).some(f => banS.has(f))) continue;
        const bev = {m: mm, d, h}, ri = innerTop(b, bev), inner = {z: T, r: ri};
        const inR = (x, y) => x > ri[0] + 0.05 && x < ri[2] - 0.05 && y > ri[1] + 0.05 && y < ri[3] - 0.05;
        if (links.some(sf => !BGAcc.linked(sf, inner))) continue;
        if (roofs.some(q => !BGAcc.linked({z: top(q), r: roofRect.get(q)}, inner))) continue;
        if (flo.some(n => !n.walls.some(Wl => Wl.b !== b && doorOK(ri, Wl)))) continue;
        if (tts.some(sf => !BGAcc.linked(sf, inner))) continue;
        if (stand.some(q => !(q.x >= ri[0] - EPS && q.y >= ri[1] - EPS && q.x + q.l <= ri[2] + EPS && q.y + q.w <= ri[3] + EPS))) continue;
        if (legsOn.some(p => legPts(p).some(([x, y]) => x >= b.x - EPS && x <= b.x + b.l + EPS && y >= b.y - EPS && y <= b.y + b.w + EPS && !inR(x, y)))) continue;
        b.bev = bev; roofRect.set(b, ri); break;
      }
    }
  }

  /* ---------------- platform legs (C++ leg_pts + support) ---------------- */
  function legPts(p){
    const x0 = p.x, y0 = p.y, x1 = p.x + p.l, y1 = p.y + p.w;
    const pts = [[x0 + 0.35, y0 + 0.35], [x1 - 0.35, y0 + 0.35], [x0 + 0.35, y1 - 0.35], [x1 - 0.35, y1 - 0.35]];
    if (p.l > 6) pts.push([(x0 + x1) / 2, y0 + 0.35], [(x0 + x1) / 2, y1 - 0.35]);
    if (p.w > 6) pts.push([x0 + 0.35, (y0 + y1) / 2], [x1 - 0.35, (y0 + y1) / 2]);
    return pts;
  }
  const topOf = q => q.z + (q.t === 'plat' ? PT : q.h);
  function supportOf(x, y, self, P){
    let best = 0, by = null;
    for (const q of P){ if (q === self || (q.t !== 'box' && q.t !== 'plat' && q.t !== 'stair')) continue;
      const z = topOf(q);
      if (z <= self.z + 0.01 && z > best && q.x - 1e-6 <= x && x <= q.x + q.l + 1e-6 && q.y - 1e-6 <= y && y <= q.y + q.w + 1e-6){ best = z; by = q; } }
    return {base: best, by};
  }
  /* a platform gets no legs (legs:false) when the leg would stand on stairs (C++ stops it at their top height = in the air), on another platform
     by the wall (in front of the floor door - C++ does not check the upper doors of legs), in the roof bevel zone, in the lane of an arm's entry / exit,
     or when it is longer than 9 m (cantilever footbridge instead of 30 - 90 m columns) */
  function legsPass(P, boxes){
    const atWall = pl => boxes.some(b => wallsOf(b).some(Wl => { const r = rectOf(pl), z = pl.z + PT; if (z < b.z - 0.3 || z > top(b) - 2.5) return false;
      const near = Wl.ax === 'x' ? (Wl.out > 0 ? r[0] - Wl.at : Wl.at - r[2]) : (Wl.out > 0 ? r[1] - Wl.at : Wl.at - r[3]);
      const al = Wl.ax === 'x' ? Math.min(r[3], Wl.s1) - Math.max(r[1], Wl.s0) : Math.min(r[2], Wl.s1) - Math.max(r[0], Wl.s0);
      return near <= 0.3 && near > -0.3 && al >= 1; }));
    for (const p of P){
      if (p.t !== 'plat' || p.legs === false) continue;
      let bad = false;
      const near = P.filter(q => q !== p && q.x <= p.x + p.l + EPS && q.x + q.l >= p.x - EPS && q.y <= p.y + p.w + EPS && q.y + q.w >= p.y - EPS && q.z < p.z + 0.02);
      for (const [x, y] of legPts(p)){
        const {base, by} = supportOf(x, y, p, near);
        if (p.z - base < 0.5) continue;
        if (p.z - base > 9.01){ bad = true; break; }
        if (by && by.t === 'stair'){ bad = true; break; }
        if (by && by.t === 'box' && by.tri){ bad = true; break; }        // leg on a triangle / wedge (shell)
        if (by && by.t === 'plat' && atWall(by)){ bad = true; break; }
        if (by && by.t === 'box' && by.bev){ const ri = innerTop(by); if (!(x > ri[0] && x < ri[2] && y > ri[1] && y < ri[3])){ bad = true; break; } }
        for (const q of near){ if (q.t !== 'stair') continue; const e = BGAcc.stairEnds(q);
          for (const [r, z] of [[e.t, q.z + q.h], [e.b, q.z]])
            if (Math.abs(base - z) < 0.05 && x > r[0] - 0.15 && x < r[2] + 0.15 && y > r[1] - 0.15 && y < r[3] + 0.15){ bad = true; break; }
          if (bad) break; }
        if (bad) break;
      }
      if (bad) p.legs = false;
    }
  }

  /* =====================================================================================================
     STRICT CHECK - C++ converter rules that bgacc does not see (fix 14. 12. after a check from three angles):
     C++ doors (ground loop / updoors: occupancy of the 0.9 m strip by neighbors, Military mullions, legs), access with roofs trimmed
     by a bevel, hanging boxes, blind landings and arms, legs on stairs / in a bevel, hologram in a neighbor, npl as a palette index
     ===================================================================================================== */
  const zrC = q => q.t === 'plat' ? [q.z - 0.5, q.z + PT + 1.2] : q.t === 'stair' ? [q.z, q.z + q.h + 1.2] : [q.z, q.z + q.h];
  const plainBox = p => p.t === 'box' && !p.form && !p.tri && !p.turn;
  function strictCheck(P){
    const res = {noDoor: 0, noDoorEx: [], bevTops: 0, float: 0, dead: 0, deadEx: [], legs: 0, holo: 0, npl: 0, hyp: 0, scrapBev: 0, ok: true};
    const boxes = P.filter(p => p.t === 'box');
    // npl must be a palette index (panel pPlate does +p.npl)
    for (const b of boxes) if (b.npl != null && typeof b.npl !== 'number') res.npl++;
    /* Scrap (stPl 5) without bevels and triangles - C++ does not support them (bare slopes) */
    for (const b of boxes) if (b.stPl === 5 && (b.bev || b.tri || (b.bevB && (b.bevB.h > 1.5 + EPS || b.bevB.d > 1.5 + EPS)))) res.scrapBev++;
    /* platform / arm end in front of the hypotenuse (C++ door into the air) */
    const TV = boxes.filter(b => BGAcc.isTriV(b));
    if (TV.length) for (const q of P){ if (q.t !== 'plat' && q.t !== 'stair') continue;
      const ss = q.t === 'plat' ? [[q.z + PT, rectOf(q)]] : (e => [[q.z, e.b], [q.z + q.h, e.t]])(BGAcc.stairEnds(q));
      for (const t of TV) for (const [z, r] of ss) if (hypRisk(r, z, t)) res.hyp++; }
    for (const t of TV) for (const [z, r] of roofSurfs(boxes, t)) if (hypRoofRisk(r, z, t)) res.hyp++;
    // access with trimmed roofs
    /* a roof covered by a box above it stays covered (even if the upper box has a bevel) - in the copy it gets form, so it has no top */
    const covered = p => P.some(q => q !== p && q.t !== 'stair' && !q.tri && Math.abs(q.z - (p.z + p.h)) < 0.05 && q.x <= p.x + 0.01 && q.y <= p.y + 0.01 && q.x + q.l >= p.x + p.l - 0.01 && q.y + q.w >= p.y + p.w - 0.01);
    const Pb = P.map(p => { if (p.t !== 'box') return p; if (covered(p)) return Object.assign({}, p, {form: 'cov'}); if (!p.bev) return p;
      const r = innerTop(p); return Object.assign({}, p, {x: r[0], y: r[1], l: r[2] - r[0], w: r[3] - r[1]}); });
    const acc = BGAcc.access(Pb);
    res.bevTops = acc.tot - acc.ok;
    // reachable surfaces (without arm ends) by height
    const reach = [], rb = new Map(); acc.nodes.forEach((n, i) => { if (acc.seen.has(i) && n.kind !== 'sb' && n.kind !== 'st'){ reach.push(n);
      const k = Math.round(n.z * 2); if (!rb.has(k)) rb.set(k, []); rb.get(k).push(n); } });
    const reachAt = z => { const out = []; for (let k = Math.round((z - 0.3) * 2) - 1; k <= Math.round((z + 0.3) * 2) + 1; k++){ const L = rb.get(k); if (L) for (const n of L) if (Math.abs(n.z - z) <= 0.3) out.push(n); } return out; };
    // legs
    const LG = [];
    for (const p of P){ if (p.t !== 'plat' || p.legs === false) continue;
      const near = P.filter(q => q !== p && q.x <= p.x + p.l + EPS && q.x + q.l >= p.x - EPS && q.y <= p.y + p.w + EPS && q.y + q.w >= p.y - EPS && q.z < p.z + 0.02);
      for (const [x, y] of legPts(p)){ const s = supportOf(x, y, p, near); if (p.z - s.base >= 0.5){ LG.push({x, y, base: s.base, top: p.z});
        if (s.by && (s.by.t === 'stair' || (s.by.t === 'box' && s.by.tri) || (s.by.t === 'box' && s.by.bev && (() => { const ri = innerTop(s.by); return !(x > ri[0] && x < ri[2] && y > ri[1] && y < ri[3]); })()))) res.legs++; } } }
    // C++ door for each floor (bgacc.floorAccess, without hidden)
    const fl = BGAcc.floorAccess(P, Object.assign({}, acc, {nodes: acc.nodes}));
    const byId = new Map(P.map(p => [p.id, p]));
    const occCache = new Map();
    const FACES = [{f: 'yp', ax: 'y', sg: 1}, {f: 'ym', ax: 'y', sg: -1}, {f: 'xm', ax: 'x', sg: -1}, {f: 'xp', ax: 'x', sg: 1}];
    const effOf = p => { const bb = p.bevB ? p.bevB.h : 0, bt = p.bev ? p.bev.h : 0; return {x0: p.x, y0: p.y, x1: p.x + p.l, y1: p.y + p.w, pz: p.z + bb, H: p.h - bb - bt}; };
    const occOf = p => {
      if (occCache.has(p)) return occCache.get(p);
      const E = effOf(p), zt = E.pz + E.H, cpo = p.stPl === 2 ? cposts(p) : null, out = {};
      for (const F of FACES){
        const v = F.ax === 'y' ? (F.sg > 0 ? E.y1 : E.y0) : (F.sg > 0 ? E.x1 : E.x0);
        const sl0 = F.sg > 0 ? v - 0.05 : v - 0.9, sl1 = F.sg > 0 ? v + 0.9 : v + 0.05, occ = [];
        for (const q of P){ if (q === p) continue; const [q0, q1] = zrC(q);
          const along = F.ax === 'y' ? Math.min(E.x1, q.x + q.l) - Math.max(E.x0, q.x) : Math.min(E.y1, q.y + q.w) - Math.max(E.y0, q.y);
          const across = F.ax === 'y' ? Math.min(sl1, q.y + q.w) - Math.max(sl0, q.y) : Math.min(sl1, q.x + q.l) - Math.max(sl0, q.x);
          if (along > 0.05 && across > 0.02 && q1 > E.pz && q0 < zt){
            const e0 = F.ax === 'y' ? Math.max(E.x0, q.x) : Math.max(E.y0, q.y), e1 = F.ax === 'y' ? Math.min(E.x1, q.x + q.l) : Math.min(E.y1, q.y + q.w);
            occ.push([e0, e1, Math.max(q0, E.pz) - E.pz, Math.min(q1, zt) - E.pz]); } }
        if (cpo) for (const u of cpo[F.f]) occ.push([u - 0.3, u + 0.3, -1, E.H + 1]);
        out[F.f] = {v, occ};
      }
      occCache.set(p, out); return out;
    };
    const feasA = fl.map(() => true);
    fl.forEach((f, fi) => {
      if (f.hidden) return;
      const p = byId.get(f.pid), E = effOf(p), m = edgeR(p) + 0.5, oc = occOf(p);
      /* C++ bev_low: a box under a top bevel (bevm) lower than 3.2 m has no door on the ground (ground loop) */
      const bevLow = !!p.bev && E.H < 3.2 - EPS;
      let feas = false; const RS = reachAt(f.z);
      for (const F of FACES){
        const {v, occ} = oc[F.f];
        const U0 = F.ax === 'y' ? E.x0 : E.y0, U1 = F.ax === 'y' ? E.x1 : E.y1;
        for (const sf of RS){
          const zl = sf.z - E.pz, ground = Math.abs(zl) <= 0.25, up = zl > 0.25 && zl <= E.H - 2.9;
          if (!ground && !up) continue;
          if (ground && (bevLow || (sf.kind === 'ground' && E.pz > 0.05))) continue;
          const r = sf.r; let reachD, near, e0, e1;
          if (F.ax === 'y'){ reachD = F.sg > 0 ? r[3] - v : v - r[1]; near = F.sg > 0 ? r[1] - v : v - r[3]; e0 = Math.max(E.x0, r[0]); e1 = Math.min(E.x1, r[2]); }
          else { reachD = F.sg > 0 ? r[2] - v : v - r[0]; near = F.sg > 0 ? r[0] - v : v - r[2]; e0 = Math.max(E.y0, r[1]); e1 = Math.min(E.y1, r[3]); }
          e0 = Math.max(e0, U0 + m); e1 = Math.min(e1, U1 - m);
          if (reachD < 1.2 || near > 0.3 || e1 - e0 < 1.6) continue;
          const a = e0 + 0.7, b = e1 - 0.7, bans = [];
          for (const o of occ){
            const hit = ground ? o[2] < 3.0 : (o[2] < zl + 3.0 && o[3] > zl + 0.05 && !(o[2] < zl - 0.05 && o[3] <= zl + 1.3));
            if (hit) bans.push([o[0] - 1.0, o[1] + 1.0]);
          }
          if (ground) for (const L of LG){ if (L.base > E.pz + 2.5 || L.top < E.pz + 0.2) continue;
            const fr = (F.ax === 'y' ? L.y - v : L.x - v) * F.sg; if (-0.3 < fr && fr < 2.0) bans.push([(F.ax === 'y' ? L.x : L.y) - 1.4, (F.ax === 'y' ? L.x : L.y) + 1.4]); }
          // C++ tries 12 random positions - the free part must be reasonably large
          const free = freeLen(a, b, bans);
          if (free >= Math.max(0.2, DOOR_FREE * (b - a))){ feas = true; break; }
        }
        if (feas) break;
      }
      feasA[fi] = feas;
    });
    /* cluster rule (C++ ConvMerge): a level of the merged mass is satisfied by the door of one member */
    const fcomp = BGAcc.levelComps(P, fl), fgood = new Set();
    fl.forEach((f, i) => { if (!f.hidden && feasA[i] && fcomp[i] >= 0) fgood.add(fcomp[i]); });
    fl.forEach((f, i) => { if (f.hidden || feasA[i] || (fcomp[i] >= 0 && fgood.has(fcomp[i]))) return;
      res.noDoor++; if (res.noDoorEx.length < 4) res.noDoorEx.push(f.pid + '@' + f.z); });
    // hanging boxes (z > 0, not touching another box)
    const A = boxes.map(aabb);
    boxes.forEach((b, i) => { if (b.z < 0.05) return;
      const ok = boxes.some((q, j) => j !== i && A[i][0] <= A[j][3] + 0.05 && A[i][3] >= A[j][0] - 0.05 && A[i][1] <= A[j][4] + 0.05 && A[i][4] >= A[j][1] - 0.05 && A[i][2] <= A[j][5] + 0.05 && A[i][5] >= A[j][2] - 0.05 &&
        ((Math.abs(A[i][2] - A[j][5]) < 0.05 && Math.min(A[i][3], A[j][3]) - Math.max(A[i][0], A[j][0]) > 0.5 && Math.min(A[i][4], A[j][4]) - Math.max(A[i][1], A[j][1]) > 0.5) ||
         Math.min(A[i][5], A[j][5]) - Math.max(A[i][2], A[j][2]) > 0.5));
      if (!ok) res.float++; });
    // blind landings (1 link and no door) and arms with a free end
    const nodes = [{z: 0, r: [-1e4, -1e4, 1e4, 1e4], id: '_g'}];
    for (const n of acc.nodes) if (n.kind !== 'ground') nodes.push({z: n.z, r: n.r, id: n.pid, kind: n.kind});
    const floorsAt = []; for (const b of boxes){ if (!plainBox(b)) continue; const bb = b.bevB ? b.bevB.h : 0, bt = b.bev ? b.bev.h : 0;
      for (let k = 0; ; k++){ const z = b.z + k * FH; if (z + 2.9 > top(b) - bt + 1e-6) break; if (z < b.z + bb - 1e-6) continue; floorsAt.push({b, z}); } }
    const hasDoor = r => floorsAt.some(({b, z}) => Math.abs(z - r.z) <= 0.3 && wallsOf(b).some(Wl => { Wl.m = edgeR(b) + 0.5; return doorOK(r.r, Wl); }));
    for (const n of nodes){
      if (n.kind !== 'top' && n.kind !== 'st' && n.kind !== 'sb') continue;
      const p = byId.get(n.id); if (!p || (p.t !== 'plat' && p.t !== 'stair')) continue;
      let deg = 0; for (const q of nodes){ if (q === n || q.id === n.id) continue; if (BGAcc.linked(n, q)) deg++; }
      if (p.t === 'stair'){ if (deg === 0){ res.dead++; if (res.deadEx.length < 4) res.deadEx.push(p.id + (n.kind === 'st' ? ' top' : ' bottom')); } continue; }
      if (deg <= 1 && !hasDoor(n)){ res.dead++; if (res.deadEx.length < 4) res.deadEx.push(p.id); }
    }
    // hologram in a neighboring box
    for (const p of boxes) for (const mk of p.marks || []){ if (mk.k !== 'holo') continue;
      const ax = mk.f[0], sg = mk.f[1] === 'p' ? 1 : -1, v = ax === 'x' ? (sg > 0 ? p.x + p.l : p.x) : (sg > 0 ? p.y + p.w : p.y), base = ax === 'x' ? p.y : p.x;
      let hit = false;
      for (let du = -mk.w / 2 + 0.25; du <= mk.w / 2 - 0.25 + 1e-9 && !hit; du += 0.5) for (let dz = 0.25; dz <= mk.h - 0.25 + 1e-9 && !hit; dz += 0.5){
        const u = base + mk.u + du, z = p.z + mk.z + dz, px = ax === 'x' ? v + sg * 0.3 : u, py = ax === 'x' ? u : v + sg * 0.3;
        for (const q of boxes){ if (q !== p && px > q.x + 0.02 && px < q.x + q.l - 0.02 && py > q.y + 0.02 && py < q.y + q.w - 0.02 && z > q.z + 0.02 && z < q.z + q.h - 0.02){ hit = true; break; } } }
      if (hit) res.holo++; }
    res.ok = !res.noDoor && !res.bevTops && !res.float && !res.dead && !res.legs && !res.holo && !res.npl && !res.hyp && !res.scrapBev;
    return res;
  }
  function strictBad(s){ return s.noDoor + s.bevTops + 2 * s.float + s.dead + s.legs + s.holo + 3 * s.npl + s.hyp + s.scrapBev; }

  const STY = [0, 2, 4, 5];
  const COLS = {0: [3, 4, 5, 6, 0, 1, 2], 2: [9, 8, 2, 1, 3, 7], 4: [0, 1, 2, 3, 4, 5], 5: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]};
  function groupOf(role){ return role.replace(/^(podium)\d+$/, '$1'); }
  function winScheme(role, R){
    const band = () => ({winVar: false, winW: R.pick([75, 100, 100]), winH: R.pick([1.5, 2, 2, 2.5])});
    const tall = () => ({winVar: false, winW: R.pick([10, 20, 35]), winH: R.pick([2.5, 3, 3.5])});
    const dots = () => ({winN: R.pick([25, 35, 40, 50, 60])});
    const dense = () => ({winN: R.pick([75, 100])});
    if (/pylon|leg|mech|support/.test(role)) return R.chance(0.8) ? {winN: 0} : {winN: 25};
    if (/beam|band|block|bridge|podium|crown|cap/.test(role)) return R.chance(0.6) ? band() : (R.chance(0.5) ? dots() : {winN: 0});
    return R.wpick([band, dots, tall, dense, () => ({winN: 0})], [3, 3, 1.5, 1, 0.5])();
  }
  /* panel palette (NAVY_PLATE): npl = index of the nearest color, even when plCols is a custom '#rrggbb' (panel pPlate does +p.npl) */
  const NAVY_PLATE = [0x34487c, 0x3c4148, 0x26282b, 0x6b7178, 0x8d8f91, 0xbfc1c3, 0xeceef0, 0x5c1a16, 0x5e3c22, 0x3b5a30];
  function plcNear(hex){ const c = parseInt(hex.slice(1), 16); let b = 0, bd = Infinity;
    NAVY_PLATE.forEach((q, i) => { let d = 0; for (const sh of [16, 8, 0]){ const a = ((c >> sh) & 255) - ((q >> sh) & 255); d += a * a; } if (d < bd){ bd = d; b = i; } }); return b; }

  /* mass groups by role (same role = same look) */
  function groupsOf(boxes){
    const groups = [], gi = new Map();
    for (const b of boxes){ const g = groupOf(b.role); if (!gi.has(g)){ gi.set(g, groups.length); groups.push({g, boxes: [], vol: 0}); } const G = groups[gi.get(g)]; G.boxes.push(b); G.vol += b.l * b.w * b.h; }
    const touch = (a, b) => { const A = aabb(a), B = aabb(b); return A[0] <= B[3] + 0.05 && A[3] >= B[0] - 0.05 && A[1] <= B[4] + 0.05 && A[4] >= B[1] - 0.05 && A[2] <= B[5] + 0.05 && A[5] >= B[2] - 0.05; };
    const adj = groups.map(() => new Set());
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++){
      const a = gi.get(groupOf(boxes[i].role)), b = gi.get(groupOf(boxes[j].role)); if (a !== b && touch(boxes[i], boxes[j])){ adj[a].add(b); adj[b].add(a); } }
    return {groups, adj};
  }
  /* group styles BEFORE the solver (Military mullions change door positions; rounded edges the door border). Look check: the mix is not a
     patchwork - the main style has ~70 % of the volume (core, towers, podium), 1 - 3 smaller groups (head, strips, consoles, bridges ...) get an accent;
     accents do not touch each other; in ~25 % of buildings the "mix" is just one style. */
  function pickStyles(boxes, R, style){
    const {groups, adj} = groupsOf(boxes);
    const order = groups.map((g, i) => i).sort((a, b) => groups[b].vol - groups[a].vol);
    const tot = groups.reduce((s, g) => s + g.vol, 0);
    const gst = new Array(groups.length);
    if (style !== 'mix' && style != null && STY.includes(+style)) gst.fill(+style);
    else {
      const sh = R.shuffle(STY.slice()), main = sh[0];
      gst.fill(main);
      if (groups.length > 1 && !R.chance(0.25)){
        const acc = sh.slice(1, 1 + R.wpick([1, 2], [3, 2]));
        const accentRole = /head|band|cant|mod|bridge|cap|crown|podium|annex|entry|mech|pylon|beam|back2|step|zikT|tetT|wing|leg|support/;
        const cand = order.slice(1).filter(i => groups[i].vol <= 0.45 * tot).sort((a, b) => (accentRole.test(groups[b].g) ? 1 : 0) - (accentRole.test(groups[a].g) ? 1 : 0) || R.f() - 0.5);
        const nA = R.int(1, Math.min(3, cand.length)); let used = 0, vol = 0; const accs = [];
        for (const i of cand){
          if (accs.length >= nA) break;
          if (vol + groups[i].vol > 0.4 * tot) continue;
          if (accs.some(j => adj[i].has(j)) && R.chance(0.8)) continue;
          gst[i] = acc[used++ % acc.length]; accs.push(i); vol += groups[i].vol;
        }
      }
    }
    groups.forEach((G, i) => {
      const round = R.chance(/core|tower|slab|block|back|wing|step|tet|zikT/.test(G.g) ? 0.3 : 0.15);
      for (const b of G.boxes){ b.stPl = gst[i]; if (round) b.edgeRound = true; }
    });
    return {groups, gst, order};
  }
  function assignLook(S, R, style, dens){
    const boxes = S.B, {groups} = groupsOf(boxes);
    const gst = groups.map(G => G.boxes[0].stPl);
    const order = groups.map((g, i) => i).sort((a, b) => groups[b].vol - groups[a].vol);
    const main = gst[order[0]];
    groups.forEach((G, i) => {
      const st = gst[i], cols = COLS[st], c0 = R.pick(cols); let c1 = R.pick(cols); if (c1 === c0) c1 = cols[(cols.indexOf(c0) + 1) % cols.length];
      const area = Math.max(...G.boxes.map(b => Math.max(b.l, b.w) * b.h));
      const dark = R.chance(0.15) ? R.pick(['#111213', '#1c1d1f', '#2b2d30']) : null;
      /* npl always a palette index (fix: the string '#rrggbb' crashed the panel on a Navy module with a hologram - pWinC) */
      const L = Object.assign({stPl: st, npl: dark ? plcNear(dark) : c0, plCols: dark ? [dark] : [c0, c1]},
        winScheme(G.g, R), {plSize: area > 500 ? R.pick([1, 2, 2]) : area > 200 ? R.pick([0, 1, 1]) : R.pick([0, 0, 1]),
          plThick: /pylon|leg/.test(G.g) ? 2 : R.pick([0, 1, 1, 2])});
      if (st === 5 || R.chance(0.2)) L.plWear = st === 5 ? R.int(3, 4) : R.int(1, 3);
      const noRail = R.chance(0.1);
      for (const b of G.boxes){ Object.assign(b, JSON.parse(JSON.stringify(L))); b.rs = R.int(1, 999);
        b.rail = !(noRail || !b._roof || (b.bev && b.bev.m === 'all' && b.l * b.w < 60)); }
    });
    /* holograms on a free large wall (1 - 2): the whole hologram rectangle free (not in a neighbor), above the ground door band
       (>= 3.5 m above the wall bottom), wall without circulation and without a neighbor's roof in a 1 m strip (terrace = a door on that wall) */
    const busy = (b, Wl) => S.circ.some(p => { const A = aabb(p); const o = Wl.ax === 'x' ? (Wl.out > 0 ? A[0] - Wl.at : Wl.at - A[3]) : (Wl.out > 0 ? A[1] - Wl.at : Wl.at - A[4]);
      const al = Wl.ax === 'x' ? Math.min(A[4], Wl.s1) - Math.max(A[1], Wl.s0) : Math.min(A[3], Wl.s1) - Math.max(A[0], Wl.s0);
      return o > -0.05 && o < 1 && al > 0 && A[5] > b.z && A[2] < top(b); }) ||
      boxes.some(q => { if (q === b || top(q) <= b.z + 0.05 || top(q) >= top(b) - 0.05) return false; const A = aabb(q);
        const o = Wl.ax === 'x' ? (Wl.out > 0 ? A[0] - Wl.at : Wl.at - A[3]) : (Wl.out > 0 ? A[1] - Wl.at : Wl.at - A[4]);
        const al = Wl.ax === 'x' ? Math.min(A[4], Wl.s1) - Math.max(A[1], Wl.s0) : Math.min(A[3], Wl.s1) - Math.max(A[0], Wl.s0);
        return o > -1 && o < 0.05 && al > 0; });
    const holoFree = (b, Wl, u, z, w, h) => {
      for (let du = -w / 2 + 0.25; du <= w / 2 - 0.25 + 1e-9; du += 0.5) for (let dz = 0.25; dz <= h - 0.25 + 1e-9; dz += 0.5){
        const uu = Wl.s0 + u + du, zz = b.z + z + dz, px = Wl.ax === 'x' ? Wl.at + Wl.out * 0.3 : uu, py = Wl.ax === 'x' ? uu : Wl.at + Wl.out * 0.3;
        if (S.insideBox(px, py, zz, b)) return false; }
      return true; };
    const cand = [];
    for (const b of boxes){ if (b.h < 9) continue; for (const Wl of b._walls){ const len = Wl.s1 - Wl.s0; if (len < 8 || !S.wallFree(b, Wl, b.z + b.h / 2 - 1.5) || busy(b, Wl)) continue; cand.push({b, Wl, a: len * b.h}); } }
    cand.sort((a, b) => b.a - a.a);
    const nH = cand.length ? (R.chance(0.75) ? R.int(1, 2) : 0) : 0, usedB = new Set();
    for (const c of cand){
      if (usedB.size >= nH) break; if (usedB.has(c.b)) continue;
      const b = c.b, len = c.Wl.s1 - c.Wl.s0, lo = (b.bevB ? b.bevB.h : 0) + 3.5, hi = b.h - (b.bev ? b.bev.h : 0) - 1;
      if (hi - lo < 3.5) continue;
      for (let tr = 0; tr < 4; tr++){
        const w = R.rr(4, Math.min(8, len - 3)), h = R.rr(3, Math.min(7.5, hi - lo));
        const u = R.rr(1.5 + w / 2, len - 1.5 - w / 2), z = R.rr(lo, hi - h);
        if (!holoFree(b, c.Wl, u, z, w, h)) continue;
        b.marks = [{k: 'holo', f: c.Wl.f, u, z, w, h}]; usedB.add(b); break;
      }
    }
    // document keys
    const used = Array.from(new Set(gst));
    const ci = () => 'c' + R.int(0, 9);
    const look = {style: 0, styleAll: false, eqPlates: false, navyDoor: 1, navyPlate: R.int(0, 5), navyTrim: R.int(0, 4), navyWin: R.pick([-1, -1, 1, 2, 3]),
      plOff: false, plVar: R.pick([0, 30, 60, 60, 100]), plOmit: R.pick([0, 4, 10, 10, 20]), plThick: R.int(0, 2), plSize: R.pick([0, 0, 1, 2]),
      plWear: R.int(1, 4), ivy: R.chance(0.1) ? R.pick([15, 40]) : null, pipeD: R.pick([null, 5, 15, 20, 35]),
      winN: null, winVar: null, winH: null, winW: null, cabAmt: R.pick([25, 50, 60, 75]), pipeW: R.pick([20, 40, 55, 70]),
      grAmt: R.pick([0, 0, 25, 35, 50, 60, 90]), grSz: R.pick([100, 150, 200, 250]), grZone: R.int(0, 1), grSet: 'grafity',
      stPl: main, plCols: [R.int(0, 9), R.int(0, 9)], clRail: R.chance(0.5) ? 'c0' : ci(), clPipe: ci(), clLeg: ci(),
      winGl: R.chance(0.2) ? 'd' : 'l' + R.int(0, 9) + 's' + R.int(2, 4) + 'p' + R.pick([30, 50, 60, 70, 80]),
      skTop: R.pick(['', 'c' + R.int(0, 9), 'g' + R.int(0, 9)]), skBot: R.pick(['', '', 'c' + R.int(0, 9), 'g' + R.int(0, 9)])};
    if (used.includes(5)) Object.assign(look, {scMode: R.int(0, 1), scCol: R.int(0, 6), scCorr: R.pick([20, 40, 60]), scPatch: R.pick([20, 40, 60])});
    return {look, styles: used};
  }

  /* =====================================================================================================
     ASSEMBLY, TRANSFORMATION, ATTEMPTS
     ===================================================================================================== */
  const BOX_KEYS = ['stPl', 'npl', 'plCols', 'winN', 'winVar', 'winW', 'winH', 'plSize', 'plThick', 'plWear', 'pipeD', 'rs'];
  function finalPieces(S, sid, tris){
    const out = []; let i = 0;
    const id = () => 'r' + sid + '_' + (i++);
    for (const b of S.B){
      const p = {id: id(), t: 'box', l: b.l, w: b.w, h: b.h, x: b.x, y: b.y, z: b.z, rail: b.rail !== false, top: 'grey', turn: false, marks: b.marks || []};
      if (!b.edgeRound) p.edge = 'sharp';                      // no key = rounded edges (panel default, samples B51 / B52)
      if (b.bev) p.bev = Object.assign({}, b.bev); if (b.bevB) p.bevB = Object.assign({}, b.bevB);
      for (const k of BOX_KEYS) if (b[k] !== undefined) p[k] = b[k];
      out.push(p);
    }
    /* shell: triangles and wedges (style set explicitly - C++ tri_inherit would otherwise take the neighbor's style) */
    for (const b of tris || []){
      const p = BGAcc.isTriV(b) ? {id: id(), t: 'box', tri: b.tri, l: b.l, w: b.w, h: b.h, x: b.x, y: b.y, z: b.z, rail: b.rail !== false, top: 'grey', turn: false, marks: [], edge: 'sharp'}
        : {id: id(), t: 'box', tri: b.tri, l: b.l, w: b.w, h: b.h, x: b.x, y: b.y, z: b.z, turn: false};   // wedge: keys in the panel form (lieSplit deletes marks / top / edge)
      if (!BGAcc.isTriV(b) && b.tri.endsWith('zp')) p.rail = false;
      for (const k of BOX_KEYS) if (b[k] !== undefined) p[k] = b[k];
      out.push(p);
    }
    for (const c of S.circ){ const p = Object.assign({id: id()}, c); for (const k of Object.keys(p)) if (k[0] === '_') delete p[k]; out.push(p); }
    return out;
  }
  const SWAPF = {xm: 'ym', ym: 'xm', xp: 'yp', yp: 'xp'}, SWAPM = {x: 'y', y: 'x', all: 'all'};
  function transform(P, Wl, Dl, rot, mx, my){
    for (const p of P){
      if (rot){ let t = p.x; p.x = p.y; p.y = t; t = p.l; p.l = p.w; p.w = t;
        if (p.t === 'stair') p.dir = [1, 0, 3, 2][p.dir];
        if (p.tri) p.tri = rotTri(p.tri);
        if (p.bev) p.bev.m = SWAPM[p.bev.m]; if (p.bevB) p.bevB.m = SWAPM[p.bevB.m];
        if (p.marks) p.marks.forEach(mk => { mk.f = SWAPF[mk.f]; }); }
    }
    const W = rot ? Dl : Wl, D = rot ? Wl : Dl;
    for (const p of P){
      if (mx){ p.x = r2(W - p.x - p.l); if (p.t === 'stair' && p.dir % 2 === 0) p.dir = 2 - p.dir; if (p.tri) p.tri = flipTri(p.tri, 'x');
        if (p.marks) p.marks.forEach(mk => { if (mk.f === 'xm' || mk.f === 'xp') mk.f = mk.f === 'xm' ? 'xp' : 'xm'; else mk.u = r2(p.l - mk.u); }); }
      if (my){ p.y = r2(D - p.y - p.w); if (p.t === 'stair' && p.dir % 2 === 1) p.dir = 4 - p.dir; if (p.tri) p.tri = flipTri(p.tri, 'y');
        if (p.marks) p.marks.forEach(mk => { if (mk.f === 'ym' || mk.f === 'yp') mk.f = mk.f === 'ym' ? 'yp' : 'ym'; else mk.u = r2(p.w - mk.u); }); }
    }
    let x0 = 1e9, y0 = 1e9; for (const p of P){ x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); }
    for (const p of P){ p.x = r2(p.x - x0); p.y = r2(p.y - y0); }
  }
  function badness(r){
    return (r.tops - r.topsOk) + r.floorsBad.length + 2 * r.collisions.length + 2 * r.steep + (r.inBounds === false ? 5 : 0);
  }
  function circParams(R, hint){
    const Ld = R.chance(0.25) ? 5 : 6;
    return {Ld, lanes: Ld === 5 ? [[0.5, 2.5], [2.5, 4.5]] : [[0.5, 2.5], [3.5, 5.5]], galD: R.pick([2.5, 3, 3, 3.5, 4]), maxExt: 8, maxOut: 10,
      bridgeW: R.pick([2.5, 3, 3, 3.5]), perpB: R.range(-0.8, 0.6) + (hint.perp || 0), galB: R.range(-0.2, 0.7), sglB: R.range(-0.1, 0.9),
      flB: R.range(0, 0.6), brB: R.range(-0.2, 0.5), cost: 0.035, towerC: R.range(0.6, 2.2), jit: 0.5, nS: 7, maxFail: 0,
      faceB: Object.assign({xm: 0, xp: 0, ym: 0, yp: 0}, hint.faces || {}), glassC: hint.shell ? R.range(1.0, 1.6) : 0};
  }
  function fits(a, W, D, H){ return H >= a.minH - EPS && ((W >= a.minW && D >= a.minD) || (D >= a.minW && W >= a.minD)); }

  /* the podium fits: under it Dl >= 24 (in at least one rotation) and above it minH of the upper archetype */
  function fitsPod(a, W, D, H){ return a.pod && H >= a.minH + FH - EPS && ((W >= a.minW + 4 && D >= Math.max(24, a.minD + 9)) || (D >= a.minW + 4 && W >= Math.max(24, a.minD + 9))); }
  function attempt(W, D, H, R, o){
    if (o.shell) return attemptShell(W, D, H, R, o);
    let arch = o.arch && ARCH_BY[o.arch];
    let podium = false, podSkip = false;
    if (o.arch === 'podium'){ podium = true; arch = null; }
    let pool = ARCH.filter(a => fits(a, W, D, H) && (a.wt > 0 || (a.big && W * D >= 2500)));
    const wtOf = a => a.big ? (W * D >= 2500 ? a.big * Math.min(2.5, W * D / 2500) : 0) : a.wt;
    if (podium){ const pp = pool.filter(a => fitsPod(a, W, D, H)); if (pp.length) pool = pp; else { podium = false; podSkip = true; } }
    if (!arch || !fits(arch, W, D, H)){ if (!pool.length) arch = ARCH_BY.block; else arch = R.wpick(pool, pool.map(wtOf)); }
    const canRot = W >= arch.minD && D >= arch.minW, canStr = W >= arch.minW && D >= arch.minD;
    let rot = canRot && canStr ? R.chance(0.5) : canRot && !canStr;
    if (podium && (rot ? W : D) < 24 && (rot ? D : W) >= 24 && (rot ? canStr : canRot)) rot = !rot;   // the podium needs depth >= 24
    const Wl = rot ? D : W, Dl = rot ? W : D;
    if (!podium && arch.pod && o.arch !== arch.id && Dl >= 28 && H >= arch.minH + 9 && R.chance(0.4)) podium = true;
    if (podium && !(Dl >= 24 && H >= arch.minH + 4.5)){ if (o.arch === 'podium') podSkip = true; podium = false; }
    const m = new Massing(Wl, Dl, H, R, o.dens); m.simple = !!o.simple;
    const ok = podium ? withPodium(m, arch) : arch.fn(m);
    if (!ok || !m.boxes.length) return null;
    if (!o.simple){ articulate(m); enrich(m); }
    return finish(m, W, D, H, R, o, {rot, Wl, Dl, arch, podium, podSkip});
  }
  /* shell: archetype p_* (kind 'arch') or a wrap of a finished archetype (kind 'wrap').
     Fix 14. 12. (load / look check):
     - a forced p_* with an unsuitable fixed style (e.g. p_diamond + Military, p_vklin + Scrap) -> a compatible substitute p_* (info.archSubst),
       in a mix the shell style changes; the random pick in a mix no longer excludes p_diamond / p_vklin / p_modules (the style changes);
     - a forced podium is kept with the shell (wrap of the podium + upper archetype);
     - large lot: random wrap, a forced p_* in a sub-frame;
     - shell metric (shellMetrics): glass >= 20 %, metal >= 20 % of the facade, no glass without a visible window row, otherwise the attempt is rejected */
  /* fix 14. 12. (look check: 60 % of arms at glass): the p_* circulation is at the back (reserve 6 - 7 m behind the core) -> the rear wall of the glass
     core often gets a metal shell slab (2.5 - 4 m, overlap 0.5 m) when >= 6 m remain behind it for a stair tower */
  function backSlab(m){
    const R = m.R; if (!R.chance(0.85)) return;
    for (const G of m.boxes.slice()){
      if (!GLASS_RE.test(G.role) || G.z > EPS || G.h < 3 * FH - EPS) continue;
      const t = R.rr(2.5, 4), o = 0.5, yb = G.y + G.w - o;
      if (yb + o + t + 6 > m.D + EPS) continue;
      const hS = G.h >= 5 * FH && R.chance(0.35) ? G.h - FH : G.h;
      m.sbox(G.x, yb, 0, G.l, t + o, hS, 'shback', [G].concat(m.boxes.filter(q => SHELL_RE.test(q.role))), {props: bigBevProps(m, t, G.l, hS, 'x')});   // may overlap the shell (merges)
    }
  }
  const SHST = {tries: 0, rej: 0, rejGl: 0, rejMe: 0, rejBad: 0, by: {}};
  function attemptShell(W, D, H, R, o){
    let sh = shellStyles(R, o.style);
    const mix = !(o.style !== 'mix' && o.style != null && STY.includes(+o.style));
    let kind = o.shell === 'arch' || o.shell === 'wrap' ? o.shell : (R.chance(0.7) ? 'arch' : 'wrap');
    let sa = null, subst = null;
    if (kind === 'arch'){
      sa = o.arch && SHELL_BY[o.arch];
      if (sa && !fits(sa, W, D, H)) return null;
      if (sa && !shNeed(sa, sh)){
        if (mix) sh = reStyle(sh, sa, R);
        else { const pool = SHELL_ARCH.filter(a => fits(a, W, D, H) && shNeed(a, sh)); subst = sa.id;
          sa = pool.length ? R.wpick(pool, pool.map(a => a.wt)) : null; if (!sa) kind = 'wrap'; }
      }
      if (!sa && kind === 'arch' && !subst){
        const pool = SHELL_ARCH.filter(a => fits(a, W, D, H) && !shBig(W, D) && !(a.maxH && H > a.maxH + EPS) && (mix || shNeed(a, sh)));
        if (!pool.length) kind = 'wrap'; else { sa = R.wpick(pool, pool.map(a => a.wt)); if (!shNeed(sa, sh)) sh = reStyle(sh, sa, R); }
      }
    }
    let arch = null, podium = false, podSkip = false;
    const podReq = kind === 'wrap' && o.arch === 'podium';
    if (kind === 'wrap'){
      arch = o.arch && ARCH_BY[o.arch];
      let pool = ARCH.filter(a => a.wt > 0 && fits(a, W, D, H));
      if (podReq){ const pp = pool.filter(a => fitsPod(a, W, D, H)); if (pp.length){ podium = true; pool = pp; } else podSkip = true; }
      if (!arch || !fits(arch, W, D, H)){ if (!pool.length) return null; arch = R.wpick(pool, pool.map(a => a.wt)); }
    }
    const A = sa || arch;
    const canRot = W >= A.minD && D >= A.minW, canStr = W >= A.minW && D >= A.minD;
    let rot = canRot && canStr ? R.chance(0.5) : canRot && !canStr;
    if (podium && (rot ? W : D) < 24 && (rot ? D : W) >= 24 && (rot ? canStr : canRot)) rot = !rot;
    const Wl = rot ? D : W, Dl = rot ? W : D;
    const m = new Massing(Wl, Dl, H, R, o.dens); m.sh = sh;
    SHST.tries++;
    if (sa){
      let ok;
      if (shBig(Wl, Dl)){ const sw = Math.min(Wl, SH_LIM.l), sd = Math.min(Dl, SH_LIM.s), ox = r2(R.rr(0, Wl - sw)), oy = r2(R.rr(0, Dl - sd));
        m.push({ox, oy, oz: 0, W: sw, D: sd, H}, 6); ok = sa.fn(m); m.pop(); }
      else ok = sa.fn(m);
      if (!ok || !m.boxes.length) return null;
      backSlab(m);
    }
    else {
      if (!podium && !podReq && arch.pod && Dl >= 28 && H >= arch.minH + 9 && R.chance(0.3)) podium = true;
      if (podium && !(Dl >= 24 && H >= arch.minH + 4.5)){ podium = false; if (podReq) podSkip = true; }
      if (!(podium ? withPodium(m, arch) : arch.fn(m)) || !m.boxes.length) return null;
      articulate(m); enrich(m);
      if (!wrapShell(m)) return null;
    }
    pruneTris(m);
    const met = shellMetrics(m);
    /* wrap: other masses of the archetype (consoles, podium ...) are not shell - metal >= 30 % of (glass + metal) and >= 10 % of the whole facade */
    const meOk = sa ? met.meF >= SHELL_MIN.me : met.me >= SHELL_MIN.wrap * (met.gl + met.me) && met.meF >= SHELL_MIN.wrapMe, glOk = met.glF >= (sa ? SHELL_MIN.gl : SHELL_MIN.wrapGl);
    if (met.badGl || !glOk || !meOk){
      SHST.rej++; { const k = (sa ? sa.id : 'cover') + (met.badGl ? ':bad' : '') + (!glOk ? ':gl' : '') + (!meOk ? ':me' : ''); SHST.by[k] = (SHST.by[k] || 0) + 1; } if (met.badGl) SHST.rejBad++; if (!glOk) SHST.rejGl++; if (!meOk) SHST.rejMe++;
      return null;
    }
    return finish(m, W, D, H, R, o, {rot, Wl, Dl, arch: sa ? {id: sa.id, name: sa.name} : {id: arch.id + '+shell', name: arch.name + ' + shell'}, podium, podSkip, shellKind: kind,
      subst, met});
  }
  function finish(m, W, D, H, R, o, a){
    const {rot, Wl, Dl, arch, podium, podSkip} = a;
    if (m.sh) pickStylesShell(m, R); else pickStyles(m.boxes, R, o.style);
    autoBevB(m.boxes, R);
    forceBevB(m.boxes, R, o.style !== 'mix' && o.style != null && STY.includes(+o.style));
    const P = circParams(R, Object.assign({}, m.hint, {shell: !!m.sh}));
    const S = new Solver(m.boxes, Wl, Dl, H, R, P, m.sh ? {tris: m.tris, zones: triZones(m.tris)} : null);
    const solved = S.run();
    /* performance: a failed solver = the attempt will not be ok; only an estimate of errors (unserved needs) is returned, the whole attempt is
       repeated if needed (same sub-seed = same result) */
    if (!solved && o.lite) return {lite: true, arch: arch.id, bad: 0.5 + S.roofs.filter(n => !n.ok).length + S.floors.filter(n => !n.ok).length};
    S.prune();
    bevTop(S, R, o.dens);
    if (m.tris.length) hypRoofPass(S.B, m.tris);
    legsPass(S.B.concat(m.tris, S.circ), S.B);
    const {look, styles} = assignLook(S, R, o.style, o.dens);
    if (m.sh) shellLookPass(S, m, R, look, styles);
    const pieces = finalPieces(S, o.seed.toString(36), m.tris);
    const mx = R.chance(0.5), my = R.chance(0.3);
    transform(pieces, Wl, Dl, rot, mx, my);
    const report = BGAcc.report(pieces, W, D, H), strict = strictCheck(pieces);
    return {pieces, look, report, strict, bad: badness(report) + strictBad(strict),
      info: {podiumSkipped: podSkip || undefined, archetype: (podium ? 'podium+' : '') + arch.id, archetypeName: (podium ? 'Podium + ' : '') + arch.name, podium, rot, mirrorX: mx, mirrorY: my,
        shell: !!m.sh, shellKind: a.shellKind, shellStyles: m.sh ? {core: m.sh.gl, shell: m.sh.me} : undefined, wrapOps: m.wrapOps,
        tris: m.tris.filter(t => BGAcc.isTriV(t)).length, wedges: m.tris.filter(t => !BGAcc.isTriV(t)).length,
        archSubst: a.subst || undefined, shellGlass: a.met ? Math.round(a.met.glF * 100) / 100 : undefined, shellMetal: a.met ? Math.round(a.met.meF * 100) / 100 : undefined,
        bigBev: m.sh ? (m.bigBev || 0) : undefined,
        solved, circ: S.stats, styles, boxes: S.B.length, stairs: S.circ.filter(p => p.t === 'stair').length, plats: S.circ.filter(p => p.t === 'plat').length}};
  }

  /* parameter shell: 'off' / false / 0 / 'false' / 'no' -> off, 'on' / true / 1 / 'true' / 'yes' -> on, otherwise auto (fix 14. 12.:
     shell:0 or 'false' used to turn the shell on) */
  function normShell(v){
    if (v == null || v === 'auto') return {v: 'auto'};
    if (v === true || v === 1) return {v: 'on'}; if (v === false || v === 0) return {v: 'off'};
    const s = typeof v === 'string' ? v.trim().toLowerCase() : null;
    if (s === 'auto' || s === '') return {v: 'auto'};
    if (['off', 'false', '0', 'no'].includes(s)) return {v: 'off'};
    if (['on', 'true', '1', 'yes'].includes(s)) return {v: 'on'};
    return {v: 'auto', unknown: true};
  }
  function generate(opts){
    opts = opts || {};
    /* dimensions rounded down to the 0.5 grid (the building must not exceed the given wrap), W, D >= 12 (input), H >= 9 */
    const fl2 = v => Math.floor(v * 2 + EPS) / 2;
    const W = fl2(clamp(+opts.W || 40, 12, 200)), D = fl2(clamp(+opts.D || 30, 12, 200)), H = fl2(clamp(+opts.H || 45, 9, 300));
    const seed = normSeed(opts.seed == null ? 1 : opts.seed);
    const style = opts.style == null ? 'mix' : opts.style;
    const arch = opts.archetype && opts.archetype !== 'auto' ? String(opts.archetype) : null;
    const dens = opts.density == null ? 0.5 : clamp(+opts.density, 0, 1);
    const t0 = now(); let best = null, bestA = null, tries = 0;
    const MAXA = opts.maxTries || 12;
    const run = (a, rs, o) => {
      const res = attempt(W, D, H, Rng(rs), o);
      if (opts.debug && res) (opts.debug.push ? opts.debug : []).push(res.lite ? {a, lite: true, arch: res.arch, bad: res.bad} : {a, arch: res.info.archetype, ok: res.report.ok, bad: res.bad, floors: res.report.floorsBad.length, tops: res.report.tops - res.report.topsOk, col: res.report.collisions.length, st: res.strict, solved: res.info.solved});
      if (!res) return false;
      if (!bestA || res.bad < bestA.bad){ bestA = {bad: res.bad, a, o, rs}; best = res.lite ? null : res; }
      return !res.lite && res.report.ok && res.strict.ok;
    };
    let done = false;
    /* shell (14. 12.): 'auto' = own draw from the seed (~SHELL_P of buildings, if the wrap fits), 'on' / archetype p_* / 'wrap' = always.
       Attempts with a shell have their own sub-seeds; when none works out, 'auto' continues with normal attempts (same as 'off'),
       'on' tries more attempts with a shell and then the backup (a simple block without a shell) */
    const shellOpt = normShell(opts.shell), warn = [];
    if (shellOpt.unknown) warn.push('unknown parameter shell = ' + String(opts.shell) + ' → auto');
    const shA = !!arch && (!!SHELL_BY[arch] || arch === 'cover');
    if (shA && shellOpt.v === 'off') warn.push('archetype ' + arch + ' always has a shell (shell off ignored)');
    let shellOn;
    if (shA) shellOn = true;
    else if (shellOpt.v === 'off') shellOn = false;
    else if (shellOpt.v === 'on') shellOn = shellFits(W, D, H);
    else shellOn = shellFits(W, D, H) && Rng(hash2(seed ^ 0x2c1b3c6d, 977)).chance(SHELL_P);
    if (shellOn){
      const so = {arch: arch === 'cover' ? null : arch, style, dens, seed, lite: true, shell: arch === 'cover' ? 'wrap' : SHELL_BY[arch] ? 'arch' : arch ? 'wrap' : true};
      const n = MAXA + 8;   // 14. 12. evening: 'auto' also as many attempts with a shell as 'on' (more frequent shell)
      for (let a = 0; a < n && !done; a++){ tries++; done = run(a, hash2(seed ^ 0x5a17c0de, a), so); }
    }
    const t1 = tries;
    /* without a shell / the shell failed: normal attempts (fix 14. 12.: also with 'on' and a forced p_* - before the simple block backup) */
    for (let a = 0; a < MAXA && !done; a++){ tries = t1 + a + 1; done = run(a, hash2(seed, a), {arch: shA ? null : arch, style, dens, seed, lite: true}); }
    /* backup: when no attempt is ok (narrow tall wraps), a simple block is tried (several sub-seeds) */
    for (let a = 0; a < 6 && !done; a++){ tries++; done = run(900 + a, hash2(seed, 900 + a), {arch: 'block', style, dens, seed, simple: true, lite: true}); }
    if (bestA && !best){ best = attempt(W, D, H, Rng(bestA.rs), Object.assign({}, bestA.o, {lite: false})); }
    if (!best) return {pieces: [], look: {}, info: {archetype: null, seed, tries, ms: Math.round((now() - t0) * 10) / 10, W, D, H, style, error: 'no attempt produced a building'},
      report: BGAcc.report([], W, D, H)};
    best.info.seed = seed; best.info.tries = tries; best.info.ms = Math.round((now() - t0) * 10) / 10;
    best.info.W = W; best.info.D = D; best.info.H = H; best.info.style = style;
    best.info.strict = best.strict;                            // strict check (C++ converter rules), ok = best.strict.ok
    best.info.shellOpt = shellOpt.v;
    if (shA && !best.info.shell) warn.push('shell for ' + arch + ' could not be built - substitute building without a shell');
    if (arch === 'podium' && !/^podium\+/.test(best.info.archetype)) warn.push('podium did not fit - substitute ' + best.info.archetype);
    if (arch && !shA && arch !== 'podium' && best.info.archetype.replace(/^podium\+/, '').replace(/\+shell$/, '') !== arch) warn.push('archetype ' + arch + ' did not fit - substitute ' + best.info.archetype);
    if (best.info.archSubst) warn.push('archetype ' + best.info.archSubst + ' does not work with style ' + style + ' - substitute ' + best.info.archetype);
    if (warn.length) best.info.warn = warn;
    return {pieces: best.pieces, look: best.look, info: best.info, report: best.report};
  }

  function toDoc(res, name){
    const doc = {v: 1, name: name || ('Random ' + res.info.archetype + ' ' + res.info.seed), units: 'm', grid: 1, size: 40,
      axes: 'x right, y forward, z up; x,y,z = corner of the part with the smallest coordinates', count: res.pieces.length};
    Object.assign(doc, res.look);
    doc.pieces = res.pieces; doc.updated = new Date().toISOString();
    return doc;
  }

  // Slovak names of the types for the Slovak panel (LX(a, 'name') takes name_sk there)
  const ARCH_SK = {p_monolith: 'Plášť: monolit s doskami a hrotmi',
    p_slit: 'Plášť: kovový blok so sklenenou štrbinou',
    p_vklin: 'Plášť: V-dosky na kline',
    p_bracket: 'Plášť: konzola s modulmi',
    p_diamond: 'Plášť: diamant / osemuholník',
    p_needle: 'Plášť: orbitálna ihla',
    p_low: 'Plášť: nízky monolit s lampiónom',
    p_ribs: 'Plášť: rebrá a koruna / prerezaný štít',
    p_modules: 'Plášť: modulový (stĺpce modulov)',
    p_exo: 'Plášť: stupňovitý exoskelet',
    tower: 'Veža s konzolami a hlavou',
    twintower: 'Dvojveža s pásmi / mostmi',
    planks: 'Doskové veže s mostmi a korunou',
    ziggurat: 'Zikkurat / terasy',
    ridge: 'Jadro s hrebeňom modulov',
    pylons: 'Blok na pylónoch',
    lu: 'L / U s nádvorím a galériami',
    tetris: 'Tetris posunutých kvádrov',
    megaram: 'Megarám (noha, nosník, jadro / brána)',
    cluster: 'Zhluk veží so spojovacími mostmi',
    block: 'Masívny blok s nadstavbou',
    pilotis: 'Kváder na pylónoch (pilotis)',
    campus: 'Areál – parcely s rôznymi archetypmi',
    podium: 'Pódium + horný archetyp',
    cover: 'Plášť: obal náhodného archetypu'};
  return {generate, toDoc, archetypes: ARCH.map(a => ({id: a.id, name: a.name, minW: a.minW, minD: a.minD, minH: a.minH})).concat([{id: 'podium', name: 'Podium + upper building type', minW: 16, minD: 24, minH: 18}])
      .concat(SHELL_ARCH.map(a => ({id: a.id, name: a.name, minW: a.minW, minD: a.minD, minH: a.minH, shell: true})))
      .concat([{id: 'cover', name: 'Shell: around a random building type', minW: 14, minD: 14, minH: 13.5, shell: true}]).map(a => Object.assign(a, {name_sk: ARCH_SK[a.id] || a.name})),
    version: '2026-12-14-plast3', _internal: {Rng, hash2, frame, Solver, ARCH, SHELL_ARCH, attempt, strictCheck, shellMetrics, SHST, SHELL_MIN}};
});
