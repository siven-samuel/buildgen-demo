// street.js - the Streets tab of the plugin panel on the web: what BuildGenStreet.cpp does in UE (docs/web.md "Ulice na webe").
// Copies of buildings (template = the building from the WebAssembly core without its /Ulica/ parts), roads with sidewalks and kerbs in a street
// style, lamps and trees along them, paving under each building, and "Auto road" (a road in front of the buildings, new 18. 12. 2026).
// State in the panel's format (window.__bg.streetState, like UE). Coordinates: UE cm (X, Y, Z up); three (m): x = X, y = Z, z = Y.
(() => {
const A = BgApp, S = BgView, V = THREE.Vector3, $ = i => document.getElementById(i), KEY = 'bg-web-street';
const pan = () => { try { return $('p').contentWindow.__bg; } catch (e) { return null; } }, b64 = o => btoa(unescape(encodeURIComponent(JSON.stringify(o))));
const STY = { 20: 'stredovek', 21: 'viktoriansky', 22: 'rimsky', 23: 'western', 24: 'egypt' }, NAMES = { 20: 'Medieval', 21: 'Victorian', 22: 'Roman', 23: 'Western', 24: 'Egyptian' };
const NOWALK = { egypt: 1 }, WT = sty => sty && NOWALK[sty] ? ['T_Cesta', 'T_Cesta'] : ['T_Chodnik', 'T_Obrubnik'];                                             // the style has no sidewalk / kerb textures (a sand "plocha")
const SETBACK = 50, FLOOR = 200, WALK_H = 15, ROAD_H = 2;                 // cm: building 50 cm behind the sidewalk (BGS_SETBACK), paving 2 m around a building
let ST = { cp: [], rd: [], def: [800, 300, 0, 1, 1, 40, 0xFFE8CE, 0], auto: 1, n: 1 };
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.cp) ST = Object.assign(ST, s); } catch (e) {}
let sel = new Set(), draw = 0, drawing = '', placing = null, undo = [], redo = [], fresh = !localStorage.getItem(KEY);
const TPL = {}, RES = {}, PEND = {};   // RES / PEND: answers of the core (Web Worker, bg.js) per building and doc version
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(ST)); } catch (e) {} };
const snap = () => { undo.push(JSON.stringify({ cp: ST.cp, rd: ST.rd })); if (undo.length > 60) undo.shift(); redo = []; };

// ---------------------------------------------------------------- templates: a building once, its copies are matrices
// The core runs in the worker: tpl() returns null until its answer is in (then a rebuild that is not already running takes it); tplA() waits for it.
const core = (id, d, v, kit) => {
  const r = RES[id]; if (r && r.v === v) return r;
  if (!PEND[id] || PEND[id].v !== v) { const p = (kit ? Bg.live(d, id) : Bg.convert(d)).catch(e => { A.err.push('street ' + (kit ? 'live ' : 'convert ') + e.message); return null; })
      .then(o => { if (!PEND[id] || PEND[id].p !== p) return; RES[id] = { v, o }; delete PEND[id]; if (!busy) rebuild(); }); PEND[id] = { v, p }; }   // a stale answer (doc changed meanwhile) is dropped
  return null;
};
const tplA = async id => { for (;;) { const t = tpl(id); if (t || !PEND[id]) return t; await PEND[id].p; } };
const tpl = id => {
  const d = (A.D || {})[id]; if (!d || !(d.pieces || []).length) return null;
  const v = (A.ver || {})[id] || 0; let t = TPL[id]; if (t && t.v === v) return t;
  if (A.isKit(d)) {                                                     // Classic / Navy / Military / Scrap: the editor's live preview + place (needs Bg.kit() loaded)
    if (!Bg.K) { Bg.kit().then(() => rebuild()).catch(e => A.err.push('kit ' + e.message)); return null; }
    const r = core(id, d, v, 1); if (!r) return null; let R = r.o; if (!R || R.err || !(R.pcs || []).length) return null;
    if (Object.keys(R.plan.keys).some(k => /\/Ulica\//.test(k))) { const K = {}; for (const k in R.plan.keys) if (!/\/Ulica\//.test(k)) K[k] = R.plan.keys[k]; R = Object.assign({}, R, { plan: Object.assign({}, R.plan, { keys: K }) }); }   // kerbs of the building's own sidewalk: the street has its own (= UE templates)
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = 0;
    for (const q of R.pcs) { x0 = Math.min(x0, q[2] - q[5] / 2); x1 = Math.max(x1, q[2] + q[5] / 2); y0 = Math.min(y0, q[3] - q[6] / 2); y1 = Math.max(y1, q[3] + q[6] / 2); z1 = Math.max(z1, q[4] + q[7] / 2); }
    if (x0 > x1) return null;
    return TPL[id] = { v, id, kit: R, pv: { items: [], pcs: R.pcs, wear: R.wear }, org: [(x0 + x1) / 2, (y0 + y1) / 2, 0], size: [Math.round(x1 - x0), Math.round(y1 - y0), Math.round(z1)], sty: null, G: null };
  }
  const r = core(id, d, v, 0); if (!r) return null; const out = r.o;
  const pv = out && out.bld && out.bld.pv; if (!pv) return null;
  const items = pv.items.filter(it => !/\/Ulica\//.test(it[0]) && !/OkCiara_Cesta/.test(it[0]));
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = 0;
  for (const q of pv.pcs) { x0 = Math.min(x0, q[2] - q[5] / 2); x1 = Math.max(x1, q[2] + q[5] / 2); y0 = Math.min(y0, q[3] - q[6] / 2); y1 = Math.max(y1, q[3] + q[6] / 2); z1 = Math.max(z1, q[4] + q[7] / 2); }
  if (x0 > x1) return null;
  return TPL[id] = { v, id, pv: { items, pcs: pv.pcs, wear: pv.wear }, org: [(x0 + x1) / 2, (y0 + y1) / 2, 0], size: [Math.round(x1 - x0), Math.round(y1 - y0), Math.round(z1)], sty: STY[d.stPl] || 'western', G: null };
};
const F = new THREE.Matrix4().set(.01, 0, 0, 0, 0, 0, .01, 0, 0, .01, 0, 0, 0, 0, 0, 1), FI = new THREE.Matrix4().set(100, 0, 0, 0, 0, 0, 100, 0, 0, 100, 0, 0, 0, 0, 0, 1);
const cuM = c => { const a = (c.yaw || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), mx = c.m ? -1 : 1;     // template (cm, around the centre) -> UE world
  return new THREE.Matrix4().set(ca * mx, -sa, 0, c.x, sa * mx, ca, 0, c.y, 0, 0, 1, c.z || 0, 0, 0, 0, 1); };
const copyM = (c, t) => new THREE.Matrix4().multiplyMatrices(F, cuM(c)).multiply(new THREE.Matrix4().makeTranslation(-t.org[0], -t.org[1], -t.org[2])).multiply(FI);
const corners = (c, t, grow = 0) => { const a = (c.yaw || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), hx = t.size[0] / 2 + grow, hy = t.size[1] / 2 + grow;
  return [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]].map(([x, y]) => [c.x + x * ca - y * sa, c.y + x * sa + y * ca]); };
const front = c => { const a = (c.yaw || 0) * Math.PI / 180, mx = c.m ? -1 : 1; return [-mx * Math.cos(a), -mx * Math.sin(a)]; };   // front = local -X of the template

// ---------------------------------------------------------------- 2D geometry (cm)
const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const area = P => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const ccw = P => area(P) < 0 ? P.slice().reverse() : P;
const half = (P, a, b) => {                                              // the part of convex P left of a -> b
  const O = []; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], cp = cross(a, b, p), cq = cross(a, b, q);
    if (cp >= 0) O.push(p); if ((cp >= 0) !== (cq >= 0)) { const t = cp / (cp - cq); O.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } }
  return O;
};
const bb = P => { let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } return [x0, y0, x1, y1]; };
const over = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const diff = (Ps, B) => {                                                // convex pieces Ps minus convex B (CCW) = convex pieces
  const bB = bb(B), O = [];
  for (const A0 of Ps) { if (!over(bb(A0), bB)) { O.push(A0); continue; } let cur = A0;
    for (let i = 0; i < B.length && cur.length >= 3; i++) { const a = B[i], b = B[(i + 1) % B.length], out = half(cur, b, a); if (out.length >= 3 && Math.abs(area(out)) > 4) O.push(out); cur = half(cur, a, b); } }
  return O;
};
const inside = (p, B) => { for (let i = 0; i < B.length; i++) if (cross(B[i], B[(i + 1) % B.length], p) < 0) return false; return true; };
const polyD = (p, P) => inside(p, P) ? 0 : Math.min(...P.map((v, k) => segD(p, v, P[(k + 1) % P.length])[0]));
const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return [Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t), [a[0] + dx * t, a[1] + dy * t]]; };

// a road: its axis (curved = Catmull-Rom), mitred normals, the band pieces (asphalt, sidewalks) with their uv frame
const axis = r => {
  let P = r.p.map(q => [q[0], q[1]]); const cl = P.length > 2 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 5;
  if (r.c && P.length > 2) { const c = new THREE.CatmullRomCurve3((cl ? P.slice(0, -1) : P).map(q => new V(q[0], q[1], 0)), cl, 'centripetal'); P = c.getSpacedPoints(Math.max(8, Math.ceil(c.getLength() / 250))).map(v => [v.x, v.y]); }
  const Q = []; for (const p of P) if (!Q.length || Math.hypot(p[0] - Q[Q.length - 1][0], p[1] - Q[Q.length - 1][1]) > 1) Q.push(p);
  return { P: Q, cl };
};
const bands = r => {
  const { P, cl } = axis(r), n = P.length, D = [], N = [], L = [0]; if (n < 2) return null;
  for (let i = 0; i + 1 < n; i++) { const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], l = Math.hypot(dx, dy); D.push([dx / l, dy / l]); L.push(L[i] + l); }
  for (let i = 0; i < n; i++) { const a = D[i - 1] || (cl ? D[n - 2] : null), b = D[i] || (cl ? D[0] : null), na = a && [-a[1], a[0]], nb = b && [-b[1], b[0]];
    if (!na || !nb) { N.push(na || nb); continue; } let m = [na[0] + nb[0], na[1] + nb[1]]; const l = Math.hypot(m[0], m[1]) || 1; m = [m[0] / l, m[1] / l]; const k = 1 / Math.max(.4, m[0] * na[0] + m[1] * na[1]); N.push([m[0] * k, m[1] * k]); }
  const hw = r.w / 2, sw = r.s, band = (r1, r2) => { const O = []; for (let i = 0; i + 1 < n; i++) { const a = P[i], b = P[i + 1], na = N[i], nb = N[i + 1];
    O.push({ poly: ccw([[a[0] + na[0] * r1, a[1] + na[1] * r1], [b[0] + nb[0] * r1, b[1] + nb[1] * r1], [b[0] + nb[0] * r2, b[1] + nb[1] * r2], [a[0] + na[0] * r2, a[1] + na[1] * r2]]), a, d: D[i], l0: L[i] }); } return O; };
  return { P, D, N, L, cl, asph: band(-hw, hw), walk: sw > 0 ? [...band(hw, hw + sw), ...band(-hw - sw, -hw)] : [], full: band(-hw - sw, hw + sw) };
};

// ---------------------------------------------------------------- road model (three)
const G3 = () => ({ p: [], n: [], u: [] });
const putTri = (g, a, b, c, nrm, ua, ub, uc) => {                        // a, b, c three Vector3; turned so that the face looks along nrm
  const e = new V().subVectors(b, a).cross(new V().subVectors(c, a)); if (e.dot(nrm) < 0) { [b, c] = [c, b]; [ub, uc] = [uc, ub]; }
  for (const [p, u] of [[a, ua], [b, ub], [c, uc]]) { g.p.push(p.x, p.y, p.z); g.n.push(nrm.x, nrm.y, nrm.z); g.u.push(u[0], u[1]); }
};
const T3 = (p, h) => new V(p[0] / 100, h / 100, p[1] / 100), UP = new V(0, 1, 0);
const prism = (gTop, gSide, P, h, uvf, kt) => {                          // convex piece: top at h (cm) + sides down to the ground (= kerb / edge of the paving)
  const U = P.map(uvf); for (let i = 1; i + 1 < P.length; i++) putTri(gTop, T3(P[0], h), T3(P[i], h), T3(P[i + 1], h), UP, U[0], U[i], U[i + 1]);
  if (!gSide || h < 3) return;
  let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1) continue;
    const nr = new V((b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l); if (area(P) < 0) nr.negate();
    const A0 = T3(a, 0), A1 = T3(a, h), B0 = T3(b, 0), B1 = T3(b, h), u0 = s / kt, u1 = (s + l) / kt, v = h / kt; s += l;
    putTri(gSide, A0, B0, B1, nr, [u0, 0], [u1, 0], [u1, v]); putTri(gSide, A0, B1, A1, nr, [u0, 0], [u1, v], [u0, v]); }
};
const mesh = (g, mat, sh = true) => { if (!g.p.length) return null; const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(g.u, 2));
  const m = new THREE.Mesh(G, mat); m.receiveShadow = true; m.castShadow = sh; return m; };
const frameUV = (f, tile) => p => { const dx = p[0] - f.a[0], dy = p[1] - f.a[1]; return [(f.l0 + dx * f.d[0] + dy * f.d[1]) / tile, (-dx * f.d[1] + dy * f.d[0]) / tile]; };
let lampGeo = null;
const lampParts = () => lampGeo || (lampGeo = (() => {                   // the Modern lamp (= SM_UL_Lamp of the plugin): base, cone pole 7.6 m, arm 1.75 m over the road (+X), head
  const P = [new THREE.CylinderGeometry(.16, .2, .5, 12).translate(0, .25, 0), new THREE.CylinderGeometry(.06, .11, 7.6, 10).translate(0, 3.8, 0), new THREE.BoxGeometry(1.8, .08, .08).translate(.9, 7.5, 0), new THREE.BoxGeometry(.7, .16, .32).translate(1.75, 7.42, 0)];
  const merge = L => { const p = [], n = []; for (const g of L) { const q = g.toNonIndexed(); p.push(...q.attributes.position.array); n.push(...q.attributes.normal.array); } const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.length / 3 * 2), 2)); return G; };
  return { pole: merge(P), head: new THREE.BoxGeometry(.6, .03, .26).translate(1.75, 7.33, 0) };
})());
const mats = {}, matOf = (t, sty) => mats[t + '|' + sty] || (mats[t + '|' + sty] = S.MT.road(t, sty ? S.styles[sty] : null));
const FURN = { 0: { lamp: 'modern', tree: [['SM_BgStrom_1', .55]] }, 21: { lamp: ['SM_ZvLampaUlica_1', 'SM_ZvLampaUlica_2'], tree: [['SM_BgStrom_2', .48]], ram: 'SM_ZvStromRam_1' }, 24: { tree: [['SM_EgPalma_1', 1], ['SM_EgPalma_2', 1], ['SM_EgAkacia_1', .9]] } };
const h01 = (x, y) => { let h = (Math.imul(Math.round(x), 73856093) ^ Math.imul(Math.round(y), 19349663)) >>> 0; h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0; return ((h ^ (h >>> 15)) & 0xFFFF) / 65536; };

// everything along the roads: road surfaces, sidewalks with kerbs, paving under the buildings, lamps and trees (items for view.js)
const roadsModel = async () => {
  const R = ST.rd.map(r => ({ r, b: bands(r) })).filter(x => x.b), out = new THREE.Group(), items = [], groups = {}, gr = (k, t, sty) => groups[k] || (groups[k] = { g: G3(), t, sty });
  const lamps = {};
  R.forEach(({ r, b }, j) => {
    const sty = STY[r.ys] || null, kt = 100;
    for (const f of b.asph) { let Ps = [f.poly]; for (let i = 0; i < j; i++) for (const o of R[i].b.asph) Ps = diff(Ps, o.poly);
      const g = gr('a' + (sty || ''), 'T_Cesta', sty).g; for (const P of Ps) prism(g, null, P, ROAD_H, frameUV(f, sty ? 400 : 300), kt); }
    for (const f of b.walk) { let Ps = [f.poly]; R.forEach((o, i) => { if (i !== j) for (const q of o.b.asph) Ps = diff(Ps, q.poly); if (i < j) for (const q of o.b.walk) Ps = diff(Ps, q.poly); });
      const gt = gr('w' + (sty || ''), WT(sty)[0], sty).g, gs = gr('k' + (sty || ''), WT(sty)[1], sty).g;
      for (const P of Ps) prism(gt, gs, P, WALK_H, frameUV(f, sty ? 240 : 200), kt); }
    if (!sty && r.w >= 600) for (const f of b.asph) {                   // Modern: dashed centre line (3 m dash, 9 m step), not across other roads
      const e = b.P[b.P.indexOf(f.a) + 1]; if (!e) continue; const L = Math.hypot(e[0] - f.a[0], e[1] - f.a[1]);
      for (let s = (900 - f.l0 % 900) % 900; s + 300 <= L; s += 900) { const p = [f.a[0] + f.d[0] * s, f.a[1] + f.d[1] * s], q = [f.a[0] + f.d[0] * (s + 300), f.a[1] + f.d[1] * (s + 300)], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        if (R.some((o, i) => i !== j && o.b.asph.some(x => inside(m, x.poly)))) continue; const n = [-f.d[1] * 8, f.d[0] * 8];
        prism(gr('line', 'paint').g, null, [[p[0] - n[0], p[1] - n[1]], [q[0] - n[0], q[1] - n[1]], [q[0] + n[0], q[1] + n[1]], [p[0] + n[0], p[1] + n[1]]], ROAD_H + .5, () => [0, 0], kt); } }
    // lamps (60 cm from the kerb every 25 m, the other side shifted by 12.5 m) and trees (middle of the sidewalk, between the lamps); not near other roads or in buildings
    const fu = FURN[r.ys || 0] || {}, wide = r.s >= 150;
    if (!wide || (!fu.lamp && !fu.tree)) return;
    const L = b.L[b.L.length - 1], at = s => { let i = 0; while (i + 2 < b.L.length && b.L[i + 1] < s) i++; const t = (s - b.L[i]) / Math.max(1, b.L[i + 1] - b.L[i]), a = b.P[i], c = b.P[i + 1]; return { p: [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t], d: b.D[i] }; };
    const blocked = q => floors.some(P => inside(q, P)) || R.some((o, i) => i !== j && (o.b.full.some(x => inside(q, x.poly)) || o.b.asph.some(x => polyD(q, x.poly) < 900)));
    for (const side of [1, -1]) for (let s = side > 0 ? 600 : 1850; s < L - 300; s += 1250) {
      const { p, d } = at(s), n = [-d[1] * side, d[0] * side], lamp = Math.round((s - (side > 0 ? 600 : 1850)) / 1250) % 2 === 0;
      const off = lamp ? r.w / 2 + 60 : r.w / 2 + Math.min(r.s / 2, 250), q = [p[0] + n[0] * off, p[1] + n[1] * off];
      if (blocked(q)) continue; const yaw = Math.atan2(-n[1], -n[0]) * 180 / Math.PI;
      if (lamp && r.lm !== 0 && fu.lamp) { if (fu.lamp === 'modern') (lamps[r.lk ?? 0xFFE8CE] = lamps[r.lk ?? 0xFFE8CE] || []).push([q, yaw, r.li ?? 40]); else items.push([fu.lamp[h01(q[0], q[1]) * fu.lamp.length | 0], [q[0], q[1], WALK_H], yaw, {}]); }
      if (!lamp && r.tr !== 0 && fu.tree) { const k = fu.tree[h01(q[1], q[0]) * fu.tree.length | 0], sc = k[1] * (r.s < 300 ? .75 : 1) * (.85 + .3 * h01(q[0] + 7, q[1])); items.push([k[0], [q[0], q[1], WALK_H], h01(q[0], q[1] + 3) * 360, { sc }]); if (fu.ram) items.push([fu.ram, [q[0], q[1], WALK_H], yaw, {}]); }
    }
  });
  // paving under each building (copies with fl != 0): its footprint + 2 m, cut by the roads
  for (const [i, P] of floors.entries()) { const c = floorCp[i], t = TPL[c.t]; let Ps = [P]; for (const { b } of R) for (const q of b.full) Ps = diff(Ps, q.poly); for (let k = 0; k < i; k++) Ps = diff(Ps, floors[k]);
    const sty = t.sty, a = (c.yaw || 0) * Math.PI / 180, f = { a: [c.x, c.y], d: [Math.cos(a), Math.sin(a)], l0: 0 };
    const gt = gr('w' + sty, WT(sty)[0], sty).g, gs = gr('k' + sty, WT(sty)[1], sty).g; for (const Q of Ps) prism(gt, gs, Q, WALK_H, frameUV(f, sty ? 240 : 200), 100); }
  for (const k in groups) { const q = groups[k], m = mesh(q.g, q.t === 'paint' ? S.MT.paint() : await matOf(q.t, q.sty), k[0] === 'k'); if (m) out.add(m); }
  const lp = lampParts(), metal = mats.metal || (mats.metal = new THREE.MeshStandardMaterial({ color: 0x4a4f54, roughness: .45, metalness: .6 }));
  for (const col in lamps) { const L = lamps[col], a = new THREE.InstancedMesh(lp.pole, metal, L.length), h = new THREE.InstancedMesh(lp.head, S.MT.glow(+col), L.length), m = new THREE.Matrix4();
    L.forEach(([q, yaw], i) => { m.makeRotationY(-yaw * Math.PI / 180).setPosition(q[0] / 100, WALK_H / 100, q[1] / 100); a.setMatrixAt(i, m); h.setMatrixAt(i, m); });
    a.castShadow = true; a.receiveShadow = true; h.material.emissiveIntensity = 3 * Math.pow((L[0][2] || 0) / 40, .7); out.add(a, h); }
  return { out, items };
};
let floors = [], floorCp = [];

// ---------------------------------------------------------------- auto road (user 18. 12. 2026: "a road in front of the buildings")
// copies that face the same way and stand in a row share one road in front of them; two rows facing each other share one road in the middle
const autoRoads = () => {
  ST.rd = ST.rd.filter(r => !r.auto); if (!ST.auto) return;
  const C = ST.cp.map(c => { const t = TPL[c.t]; if (!t) return null; const f = front(c), tg = [-f[1], f[0]], d = c.x * f[0] + c.y * f[1] + t.size[0] / 2, u = c.x * tg[0] + c.y * tg[1];
    return { c, f, tg, d, u0: u - t.size[1] / 2, u1: u + t.size[1] / 2 }; }).filter(Boolean);
  const par = C.map((_, i) => i), root = i => par[i] === i ? i : (par[i] = root(par[i]));
  for (let i = 0; i < C.length; i++) for (let k = i + 1; k < C.length; k++) { const a = C[i], b = C[k];
    if (a.f[0] * b.f[0] + a.f[1] * b.f[1] < .94) continue;              // same way, fronts within 6 m, gap along the row under 30 m
    if (Math.abs(b.d - a.d) < 600 && Math.max(a.u0, b.u0) - Math.min(a.u1, b.u1) < 3000) par[root(k)] = root(i); }
  const rows = {}; C.forEach((x, i) => (rows[root(i)] = rows[root(i)] || []).push(x));
  const W = ST.def[0], SW = ST.def[1], R = Object.values(rows).map(L => { const f = L[0].f, tg = [-f[1], f[0]]; let d = -1e18, u0 = 1e18, u1 = -1e18;
    for (const x of L) { d = Math.max(d, x.d); u0 = Math.min(u0, x.u0); u1 = Math.max(u1, x.u1); }
    return { f, tg, d, u0, u1, done: false }; });
  const mk = (f, tg, D, u0, u1, w, s) => { const e = Math.max(600, w / 2 + s); ST.rd.push({ n: 'auto' + ST.n++, l: 'Auto road', p: [[f[0] * D + tg[0] * (u0 - e), f[1] * D + tg[1] * (u0 - e), 0], [f[0] * D + tg[0] * (u1 + e), f[1] * D + tg[1] * (u1 + e), 0]].map(q => q.map(Math.round)),
    w, s, c: 0, lm: ST.def[3], tr: ST.def[4], li: ST.def[5], lk: ST.def[6], ys: ST.def[7] || 0, auto: 1 }); };
  for (const a of R) { if (a.done) continue; a.done = true;
    const b = R.find(o => !o.done && a.f[0] * o.f[0] + a.f[1] * o.f[1] < -.94 && (() => { const g = -o.d - a.d, ou0 = -o.u1, ou1 = -o.u0; return g > 600 && g < W + 2 * SW + 2 * SETBACK + 3000 && Math.min(a.u1, ou1) > Math.max(a.u0, ou0); })());
    if (b) { b.done = true; const g = -b.d - a.d, need = W + 2 * SW + 2 * SETBACK; let w = W, s = SW; if (g < need) { s = Math.max(0, Math.min(SW, (g - 2 * SETBACK - W) / 2)); w = Math.max(300, Math.min(W, g - 2 * SETBACK - 2 * s)); }
      mk(a.f, a.tg, (a.d + -b.d) / 2, Math.min(a.u0, -b.u1), Math.max(a.u1, -b.u0), w, s); }
    else mk(a.f, a.tg, a.d + SETBACK + SW + W / 2, a.u0, a.u1, W, SW);
  }
};

// ---------------------------------------------------------------- state for the panel (= UBuildGenStreetLib::State)
const state = () => {
  const cnt = {}; for (const c of ST.cp) cnt[c.t] = (cnt[c.t] || 0) + 1;
  // test: 1 = the opened building always stands in the 3D view outside the Streets tab; without it the panel acts as in a city map and a click in the building list does not reach the view (liveOpen)
  return { map: 'Web', test: 1, ms: 0, bk: [], lcfg: [200, 1024, 0], ysl: Object.keys(STY).map(k => [+k, NAMES[k]]), def: ST.def, draw, drawing, auto: ST.auto,
    placing: placing ? placing.name : '', place_id: placing ? placing.id : '', place_at: placing ? [...placing.at, placing.yaw] : null,
    tpl: Object.values(TPL).map(t => ({ id: t.id, size: t.size, org: t.org })),
    bld: Object.entries(A.D || {}).map(([id, d]) => ({ id, name: d.name || id, pieces: (d.pieces || []).length, tpl: !!TPL[id], stale: false, size: TPL[id] ? TPL[id].size : null, copies: cnt[id] || 0, updated: d.updated || '', saved: d.updated || '', org: TPL[id] ? TPL[id].org : null, th: A.thumbs && A.thumbs[id] ? 1 : 0 })),
    cp: ST.cp.map(c => Object.assign({}, c, { sel: sel.has(c.n) })), rd: ST.rd.map(r => Object.assign({}, r, { sel: sel.has(r.n), a: r.p[0] || [0, 0, 0] })) };
};
const push = () => { const p = pan(); if (p && p.streetState) try { p.streetState(b64(state())); } catch (e) {} };
let busy = false, again = false, tPush = 0;
const changed = (geo = true) => { save(); if (geo) rebuild(); else { ov(); } clearTimeout(tPush); tPush = setTimeout(push, 0); };
const rebuild = async () => {
  if (A.mode !== 'street') return; if (busy) { again = true; return; } busy = true;
  try { do { again = false; const t0 = performance.now();
    if (!Bg.K && ST.cp.some(c => A.D && A.D[c.t] && A.isKit(A.D[c.t]))) await Bg.kit().catch(e => A.err.push('kit ' + e.message));   // kit buildings in the first pass (their packs load next to the zone models)
    for (const id of new Set(ST.cp.map(c => c.t))) await tplA(id);   // new templates: the core works in the worker, the page keeps drawing
    if (ST.auto) autoRoads();
    floorCp = ST.cp.filter(c => c.fl !== 0 && TPL[c.t]); floors = floorCp.map(c => ccw(corners(c, TPL[c.t], FLOOR)));
    const by = {}; for (const c of ST.cp) { const t = TPL[c.t]; if (!t) continue; (by[c.t] = by[c.t] || { t, mats: [] }).mats.push({ M: copyM(c, t), mir: !!c.m }); }
    const T = Object.values(by).map(x => { x.t.mats = x.mats; return x.t; }), TK = T.filter(t => t.kit);
    const pre = Promise.all(TK.map(t => S.buildKit(t.kit, { dry: 1 }))).catch(e => A.err.push('street kit ' + e.message));   // all kit templates load at the same time (packs, models, textures)
    const { out, items } = await roadsModel(), box = new THREE.Box3().setFromObject(out);
    await S.buildStreet(T.filter(t => !t.kit), items, { box, lit: 60, stale: () => again });
    if (again) continue;
    let n = S.stat.items; await pre;                                     // kit buildings: their own models and materials, added to the street (keep)
    for (const t of TK) for (const mir of [false, true]) { const Ms = t.mats.filter(c => c.mir === mir).map(c => c.M); if (!Ms.length) continue;
      if (await S.buildKit(t.kit, { keep: true, Ms, mir, box: S.box, stale: () => again, nowarm: 1 }) === false) break; n += S.stat.items; }
    if (again) continue; S.stat.items = n;
    S.extra('roads', out); S.shadow(S.box); await S.warmNew(); A.ms = performance.now() - t0; ov();   // one parallel shader compile for the kit buildings and the roads
    $('msg').textContent = `${ST.cp.length} ${ST.cp.length === 1 ? 'building' : 'buildings'}, ${ST.rd.length} ${ST.rd.length === 1 ? 'road' : 'roads'} · ${S.stat.items.toLocaleString('en')} parts, ${Math.round(A.ms)} ms`;
    if (!homed && (ST.cp.length || ST.rd.length)) { homed = true; home(); }
  } while (again); } catch (e) { A.err.push('street ' + e.stack); }
  busy = false; push();
};
let homed = false;
const home = all => { const b = new THREE.Box3(); for (const c of ST.cp) { const t = TPL[c.t]; if (t) for (const q of corners(c, t)) b.expandByPoint(new V(q[0] / 100, t.size[2] / 100, q[1] / 100)), b.expandByPoint(new V(q[0] / 100, 0, q[1] / 100)); }
  if (all || b.isEmpty()) for (const r of ST.rd) for (const q of r.p) b.expandByPoint(new V(q[0] / 100, 0, q[1] / 100)); if (b.isEmpty()) return;
  const c = b.getCenter(new V()), r = Math.max(25, b.getSize(new V()).length() * .62); A.C.target.copy(c).setY(Math.min(c.y, 6));
  let fx = 0, fz = 0; for (const q of ST.cp) { const f = front(q); fx += f[0]; fz += f[1]; } const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l; if (!ST.cp.length) { fx = -1; fz = 0; }   // from the front of the buildings, a bit from the side
  S.cam.position.copy(A.C.target).add(new V(fx - fz * .55, .6, fz + fx * .55).normalize().multiplyScalar(r)); A.C.update(); S.dirty = true; };

// ---------------------------------------------------------------- the 3D view in Streets: select, drag, place, draw roads, keys
const ray = e => { const r = $('c').getBoundingClientRect(), rc = new THREE.Raycaster(); rc.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: -(e.clientY - r.top) / r.height * 2 + 1 }, S.cam); return rc.ray; };
const ground = e => { const R = ray(e); if (R.direction.y > -1e-4) return null; const t = -R.origin.y / R.direction.y; const p = R.at(t, new V()); return [p.x * 100, p.z * 100]; };
const pick = e => {
  const R = ray(e); let best = null, bt = 1e18;
  for (const c of ST.cp) { const t = TPL[c.t]; if (!t) continue; const M = new THREE.Matrix4().multiplyMatrices(F, cuM(c)), I = M.clone().invert(), r = R.clone().applyMatrix4(I);
    const h = r.intersectBox(new THREE.Box3(new V(-t.size[0] / 2, -t.size[1] / 2, 0), new V(t.size[0] / 2, t.size[1] / 2, Math.max(300, t.size[2]))), new V()); if (!h) continue;
    const d = h.applyMatrix4(M).distanceTo(R.origin); if (d < bt) { bt = d; best = c.n; } }
  const g = ground(e); if (g) { const d = Math.hypot(g[0] / 100 - R.origin.x, g[1] / 100 - R.origin.z, R.origin.y); if (d < bt) for (const r of ST.rd) { const b = bands(r); if (b && b.full.some(x => inside(g, x.poly))) { best = r.n; break; } } }
  return best;
};
const byN = n => ST.cp.find(c => c.n === n) || ST.rd.find(r => r.n === n);
const ovMat = c => new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true, opacity: .95, toneMapped: false });
const OM = { sel: ovMat(0xff8a1a), hov: ovMat(0xffffff), gh: ovMat(0x3f99ff), dr: ovMat(0xffd23f) };
let hover = null, drag = null, tip = null;
const ov = () => {                                                       // outlines: selected (orange), under the mouse (white), placing (blue), road being drawn (yellow)
  const g = new THREE.Group(); g.userData.noAO = 1;
  const box = (c, t, m, off) => { const P = corners(Object.assign({}, c, off ? { x: c.x + off[0], y: c.y + off[1] } : {}), t), h = Math.max(3, t.size[2]) / 100, L = [];
    for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4]; for (const y of [0.05, h]) L.push(a[0] / 100, y, a[1] / 100, b[0] / 100, y, b[1] / 100); L.push(a[0] / 100, .05, a[1] / 100, a[0] / 100, h, a[1] / 100); }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(L, 3)); const l = new THREE.LineSegments(G, m); l.renderOrder = 10; l.userData.noAO = 1; g.add(l); };
  const line = (P, m, y = .3) => { const G = new THREE.BufferGeometry().setFromPoints(P.map(q => new V(q[0] / 100, y, q[1] / 100))); const l = new THREE.Line(G, m); l.renderOrder = 10; l.userData.noAO = 1; g.add(l); };
  const road = (r, m, off) => { const b = bands(off ? Object.assign({}, r, { p: r.p.map(q => [q[0] + off[0], q[1] + off[1], 0]) }) : r); if (!b) { if (r.p[0]) line([r.p[0], [r.p[0][0] + 1, r.p[0][1]]], m); return; }
    const n = b.P.length, hw = r.w / 2 + r.s; line(b.P.map((p, i) => [p[0] + b.N[i][0] * hw, p[1] + b.N[i][1] * hw]), m); line(b.P.map((p, i) => [p[0] - b.N[i][0] * hw, p[1] - b.N[i][1] * hw]), m); };
  for (const c of ST.cp) { const t = TPL[c.t]; if (!t) continue; const s = sel.has(c.n); if (s || hover === c.n) box(c, t, s ? OM.sel : OM.hov, s && drag && drag.d ? drag.d : null); }
  for (const r of ST.rd) { const s = sel.has(r.n); if (s || hover === r.n) road(r, s ? OM.sel : OM.hov, s && drag && drag.d ? drag.d : null); }
  if (placing && placing.vis) { const t = TPL[placing.id]; if (t) { box({ x: placing.at[0], y: placing.at[1], z: 0, yaw: placing.yaw }, t, OM.gh); const f = front({ yaw: placing.yaw }); line([[placing.at[0], placing.at[1]], [placing.at[0] + f[0] * (t.size[0] / 2 + 400), placing.at[1] + f[1] * (t.size[0] / 2 + 400)]], OM.gh); } }
  if (draw) { const r = ST.rd.find(q => q.n === drawing); const P = r ? r.p.slice() : []; if (tip) P.push(tip.p); if (P.length) line(P, OM.dr, .4);
    if (tip && tip.snap) { const m = new THREE.Mesh(new THREE.SphereGeometry(.6, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd23f, depthTest: false, toneMapped: false })); m.position.set(tip.p[0] / 100, .4, tip.p[1] / 100); m.renderOrder = 11; m.userData.noAO = 1; g.add(m); } }
  S.extra('ov', g);
};
// snapping a road point (BGS_SNAP 4 m): a point of another road, the axis of another road, the own first point (loop), else a 1 m grid
const snapPt = g => {
  let best = null, bd = 400;
  for (const r of ST.rd) { if (r.n === drawing) { if (r.p.length > 2) { const d = Math.hypot(g[0] - r.p[0][0], g[1] - r.p[0][1]); if (d < bd) { bd = d; best = { p: r.p[0].slice(0, 2), snap: 'loop' }; } } continue; }
    for (const q of r.p) { const d = Math.hypot(g[0] - q[0], g[1] - q[1]); if (d < bd) { bd = d; best = { p: [q[0], q[1]], snap: r.n }; } } }
  if (!best) for (const r of ST.rd) { if (r.n === drawing) continue; const b = bands(r); if (!b) continue; for (let i = 0; i + 1 < b.P.length; i++) { const [d, q] = segD(g, b.P[i], b.P[i + 1]); if (d < bd) { bd = d; best = { p: q.map(Math.round), snap: r.n }; } } }
  return best || { p: [Math.round(g[0] / 100) * 100, Math.round(g[1] / 100) * 100], snap: '' };
};
const drawClick = (g, dbl) => {
  const s = snapPt(g); let r = ST.rd.find(q => q.n === drawing);
  if (!r) { snap(); const d = ST.def; r = { n: 'road' + ST.n++, l: 'Road ' + (ST.rd.filter(q => !q.auto).length + 1), p: [], w: d[0], s: d[1], c: d[2], lm: d[3], tr: d[4], li: d[5], lk: d[6], ys: d[7] || 0 }; ST.rd.push(r); drawing = r.n; sel = new Set([r.n]); }
  const last = r.p[r.p.length - 1];
  if (last && Math.hypot(s.p[0] - last[0], s.p[1] - last[1]) < 50) { endRoad(); return; }
  r.p.push([s.p[0], s.p[1], 0]);
  if (dbl || s.snap === 'loop' || (s.snap && r.p.length > 1)) endRoad(); else changed(r.p.length > 1);
};
const endRoad = () => { const r = ST.rd.find(q => q.n === drawing); drawing = ''; if (r && r.p.length < 2) ST.rd = ST.rd.filter(q => q !== r); tip = null; changed(true); };
const place = (keep) => { if (!placing) return; snap(); const t = TPL[placing.id], d = A.D[placing.id], k = ST.cp.filter(c => c.t === placing.id).length + 1;
  if (!ST.cp.length && !ST.rd.length && t) ST.def[7] = +Object.keys(STY).find(x => STY[x] === t.sty) || 0;     // the first building gives the street its style
  const c = { n: 'cp' + ST.n++, l: (d && d.name || 'Building') + ' ' + k, t: placing.id, x: placing.at[0], y: placing.at[1], z: 0, yaw: placing.yaw, m: 0 }; ST.cp.push(c); sel = new Set([c.n]);
  if (!keep) placing = null; changed(true); };
const moveSel = (dx, dy, copy) => {
  snap(); if (copy) { const add = []; for (const c of ST.cp) if (sel.has(c.n)) add.push(Object.assign({}, c, { n: 'cp' + ST.n++, l: c.l.replace(/ \d+$/, '') + ' ' + (ST.cp.filter(q => q.t === c.t).length + add.length + 1), x: c.x + dx, y: c.y + dy }));
    ST.cp.push(...add); sel = new Set(add.map(c => c.n)); changed(true); return; }
  for (const c of ST.cp) if (sel.has(c.n)) { c.x += dx; c.y += dy; }
  for (const r of ST.rd) if (sel.has(r.n)) { r.p = r.p.map(q => [q[0] + dx, q[1] + dy, q[2] || 0]); r.auto = 0; }
  changed(true);
};
const rotSel = deg => { snap(); for (const c of ST.cp) if (sel.has(c.n)) c.yaw = ((((c.yaw || 0) + deg) % 360) + 540) % 360 - 180;
  for (const r of ST.rd) if (sel.has(r.n)) { const P = r.p, cx = P.reduce((a, q) => a + q[0], 0) / P.length, cy = P.reduce((a, q) => a + q[1], 0) / P.length, a = deg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    r.p = P.map(q => [Math.round(cx + (q[0] - cx) * ca - (q[1] - cy) * sa), Math.round(cy + (q[0] - cx) * sa + (q[1] - cy) * ca), 0]); r.auto = 0; }
  changed(true); };
const delSel = () => { if (!sel.size) return; snap(); ST.cp = ST.cp.filter(c => !sel.has(c.n)); ST.rd = ST.rd.filter(r => !sel.has(r.n)); sel = new Set(); changed(true); };
const camDir = k => { const f = new V(); S.cam.getWorldDirection(f); f.y = 0; f.normalize(); const ax = Math.abs(f.x) >= Math.abs(f.z) ? [Math.sign(f.x), 0] : [0, Math.sign(f.z)], rt = [-ax[1], ax[0]];
  return { fwd: ax, back: [-ax[0], -ax[1]], right: rt, left: [-rt[0], -rt[1]] }[k]; };
const on = () => A.mode === 'street';
$('view').addEventListener('pointerdown', e => {
  if (!on() || e.button !== 0) return;
  if (placing || draw) { drag = { x: e.clientX, y: e.clientY, tap: true }; return; }
  const n = pick(e); drag = { x: e.clientX, y: e.clientY, n, tap: true };
  if (n && sel.has(n)) { const g = ground(e); if (!g) return; drag.g0 = g; drag.alt = e.altKey; A.C.enabled = false; $('view').setPointerCapture(e.pointerId); }
}, true);
$('view').addEventListener('pointermove', e => {
  if (!on()) return;
  if (drag && drag.g0) { const g = ground(e); if (!g) return; drag.d = [Math.round((g[0] - drag.g0[0]) / 50) * 50, Math.round((g[1] - drag.g0[1]) / 50) * 50]; if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) drag.tap = false; ov(); return; }
  if (e.buttons) return;
  if (placing) { const g = ground(e); if (g) { placing.at = [Math.round(g[0] / 100) * 100, Math.round(g[1] / 100) * 100, 0]; placing.vis = true; ov(); } return; }
  if (draw) { const g = ground(e); tip = g ? snapPt(g) : null; ov(); return; }
  const n = pick(e); $('c').style.cursor = n && sel.has(n) ? 'move' : n ? 'pointer' : ''; if (n !== hover) { hover = n; ov(); }
});
$('view').addEventListener('pointerup', e => {
  if (!on() || !drag) return; const D = drag; drag = null; A.C.enabled = true;
  if (D.g0 && D.d && (D.d[0] || D.d[1]) && !D.tap) { moveSel(D.d[0], D.d[1], D.alt); return; }
  if (D.g0) ov();
  if (Math.hypot(e.clientX - D.x, e.clientY - D.y) > 5) return;      // that was turning the camera
  if (placing) { const g = ground(e); if (g) { placing.at = [Math.round(g[0] / 100) * 100, Math.round(g[1] / 100) * 100, 0]; place(e.shiftKey); } return; }
  if (draw) { const g = ground(e); if (g) drawClick(g, false); return; }
  const n = D.n; if (!n) { if (!e.shiftKey && !e.ctrlKey) sel = new Set(); }
  else if (e.shiftKey || e.ctrlKey) { if (sel.has(n)) sel.delete(n); else sel.add(n); } else sel = new Set([n]);
  changed(false);
});
$('view').addEventListener('dblclick', e => { if (on() && draw && drawing) { e.preventDefault(); endRoad(); } });
addEventListener('keydown', e => {
  if (!on() || !$('view').matches(':hover')) return; const k = e.key;
  if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y' || k === 'Z')) { const redoK = k === 'y' || e.shiftKey, from = redoK ? redo : undo, to = redoK ? undo : redo; const s = from.pop(); if (s) { to.push(JSON.stringify({ cp: ST.cp, rd: ST.rd })); Object.assign(ST, JSON.parse(s)); sel = new Set(); drawing = ''; changed(true); } e.preventDefault(); return; }
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (placing) { if (k === 'Escape') { placing = null; changed(false); } else if (k === 'r' || k === 'R') { placing.yaw = ((placing.yaw + (e.shiftKey ? -90 : 90)) + 540) % 360 - 180; changed(false); } else return; e.preventDefault(); return; }
  if (draw) { if (k === 'Enter') endRoad(); else if (k === 'Escape') { if (drawing) endRoad(); else { draw = 0; changed(false); } } else if (k === 'Backspace') { const r = ST.rd.find(q => q.n === drawing); if (r) { r.p.pop(); if (!r.p.length) { ST.rd = ST.rd.filter(q => q !== r); drawing = ''; } changed(true); } } else return; e.preventDefault(); return; }
  if (k === 'Delete' || k === 'Backspace') { delSel(); e.preventDefault(); return; }
  if (k === 'Escape') { sel = new Set(); changed(false); return; }
  if (k === 'f' || k === 'F') { home(e.shiftKey); return; }
  if (k === 'r' || k === 'R') { if (sel.size) rotSel(e.shiftKey ? -90 : 90); return; }
  const dk = { ArrowUp: 'fwd', ArrowDown: 'back', ArrowLeft: 'left', ArrowRight: 'right' }[k]; if (!dk || !sel.size) return;
  const v = camDir(dk), st = e.shiftKey ? 10 : 100; moveSel(v[0] * st, v[1] * st); e.preventDefault();      // three x = UE X, three z = UE Y
});

// ---------------------------------------------------------------- the bridge calls of the panel (ue_web.js -> BgApp.st)
const R1 = v => Promise.resolve(typeof v === 'string' ? v : JSON.stringify(v));
const viewCenter = () => { const r = $('c').getBoundingClientRect(); return ground({ clientX: r.left + r.width / 2, clientY: r.top + r.height * .6 }) || [0, 0]; };
A.st = {
  list: () => R1(state()),
  place: async id => { const t = await tplA(id); if (!t) return R1({ ok: 0, err: 'Empty building' }); draw = 0; drawing = ''; const g = viewCenter(); placing = { id, name: A.D[id].name || id, at: [Math.round(g[0] / 100) * 100, Math.round(g[1] / 100) * 100, 0], yaw: placing ? placing.yaw : 0, vis: true }; changed(false); return R1({ ok: 1 }); },
  placeRay: j => { const q = JSON.parse(j); if (!placing) return R1({ ok: 0 }); if (q.d[2] < -1e-4) { const t = -q.o[2] / q.d[2]; placing.at = [Math.round((q.o[0] + q.d[0] * t) / 100) * 100, Math.round((q.o[1] + q.d[1] * t) / 100) * 100, 0]; placing.vis = true; }
    const r = { ok: 1, at: placing.at, yaw: placing.yaw, placing: 1 }; if (q.click) { place(!!q.keep); r.placing = placing ? 1 : 0; } else ov(); return R1(r); },
  placeCmd: c => { if (!placing) return R1('0'); if (!c) placing = null; else placing.yaw = ((placing.yaw + 90 * c) + 540) % 360 - 180; changed(false); return R1('1'); },
  select: (j, add) => { const L = JSON.parse(j || '[]'); sel = add ? new Set([...sel, ...L]) : new Set(L); changed(false); return R1('1'); },
  move: j => { const q = JSON.parse(j); if (q.fin) snap();
    for (const m of q.m) { const c = ST.cp.find(x => x.n === m.n); if (c) { c.x = m.x; c.y = m.y; c.z = Math.max(0, m.z || 0); continue; } const r = ST.rd.find(x => x.n === m.n); if (r && r.p[0]) { const dx = m.x - r.p[0][0], dy = m.y - r.p[0][1]; r.p = r.p.map(p => [p[0] + dx, p[1] + dy, 0]); r.auto = 0; } }
    changed(!!q.fin); if (!q.fin) ov(); return R1('1'); },
  del: () => { delSel(); return R1('1'); }, mirror: () => { snap(); for (const c of ST.cp) if (sel.has(c.n)) c.m = c.m ? 0 : 1; changed(true); return R1('1'); },
  rotate: d => { rotSel(+d || 90); return R1('1'); }, ground: () => { for (const c of ST.cp) if (sel.has(c.n)) c.z = 0; changed(true); return R1('1'); },
  draw: v => { draw = +v ? 1 : 0; placing = null; if (!draw && drawing) endRoad(); else changed(false); return R1('1'); },
  roadSet: j => { const o = JSON.parse(j), K = { w: 'w', s: 's', c: 'c', l: 'lm', t: 'tr', i: 'li', k: 'lk', y: 'ys' }, D = { w: 0, s: 1, c: 2, l: 3, t: 4, i: 5, k: 6, y: 7 }, R = ST.rd.filter(r => sel.has(r.n));
    for (const k in o) { if (!(k in K)) continue; for (const r of R) r[K[k]] = o[k]; if (!R.length || R.some(r => r.auto)) ST.def[D[k]] = o[k]; }
    changed(true); return R1('1'); },
  auto: v => { ST.auto = +v ? 1 : 0; snap(); if (!ST.auto) ST.rd.forEach(r => { if (r.auto) { r.auto = 0; r.l = 'Road ' + r.n.replace(/\D/g, ''); } }); changed(true); return R1('1'); },
  floor: v => { for (const c of ST.cp) if (sel.has(c.n)) c.fl = +v; changed(true); return R1('1'); }, floorRoad: v => { for (const c of ST.cp) if (sel.has(c.n)) c.flr = +v; changed(false); return R1('1'); },
  save: id => { delete TPL[id]; delete RES[id]; delete PEND[id]; tpl(id); rebuild(); setTimeout(() => { const p = pan(); if (p && p.streetRefresh) p.streetRefresh(); }, 50); return R1('spustene'); },
  fill: () => R1({ ok: 0, err: 'Blocks are only in the Unreal plugin' }),
  thumb: id => R1(A.thumbs && A.thumbs[id] || ''),
  retarget: (n, id) => { const c = ST.cp.find(x => x.n === n); if (c && A.D[id]) { c.t = id; save(); } },
  docChanged: id => { delete RES[id]; delete PEND[id]; if (TPL[id]) { delete TPL[id]; if (ST.cp.some(c => c.t === id)) rebuild(); } },
  enter: async () => { // the Streets tab: the first time a sample street (the sample buildings in a row, auto road in front of them)
    if (fresh && !ST.cp.length && !ST.rd.length) { fresh = false; let y = 0; for (const id of Object.keys(A.D || {})) { const t = await tplA(id); if (!t || ST.cp.length >= 4) continue; ST.cp.push({ n: 'cp' + ST.n++, l: (A.D[id].name || 'Building') + ' 1', t: id, x: Math.round(t.size[0] / 2 / 100) * 100, y: y + Math.round(t.size[1] / 2 / 100) * 100, z: 0, yaw: 0, m: 0 }); y += Math.ceil(t.size[1] / 100) * 100 + 300; } ST.def[7] = 21; save(); }                                            // the sample street is Victorian (its own lamps and trees)
    homed = false; if (ST.cp.length) $('msg').textContent = 'Building the street…'; rebuild(); push(); },
  leave: () => { placing = null; hover = null; S.extra('ov', null); S.extra('roads', null); },
  state
};
})();
