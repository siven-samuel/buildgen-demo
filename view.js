// view.js - draws what bg_core (WebAssembly) returns, three.js r147 (docs/web.md). Materials: view_mat.js.
// Frame: UE (cm, Z up) -> three (m): x = X, y = Z, z = Y.
(() => {
const V3 = THREE.Vector3, S = window.BgView = { inst: [], models: {}, tex: {}, stat: {}, dirty: true };
const U = S.U = { aoT: { value: null }, res: { value: new THREE.Vector2(1, 1) }, aoOn: { value: 1 }, wear: { value: 0.25 }, sun: { value: new V3(0, 1, 0) }, envSky: { value: new V3(.435, .564, .652) }, envGnd: { value: new V3(.095, .148, .261) }, domeK: { value: 0.36 }, hills: { value: 0 }, gTint: { value: new V3(.5, .52, .58) } };
let R, scene, cam, sun, style; const ST = S.styles = {}, IDX = {};      // style = the main one (ground, edges); ST key -> {base, tri, tex, box, tiny}; IDX part / material name -> style

// ---------------------------------------------------------------- loading
const fetch2 = (f, n = 2) => fetch(f).catch(e => n ? new Promise(r => setTimeout(r, 400)).then(() => fetch2(f, n - 1)) : Promise.reject(e));   // thousands of kit models at once: a dropped request is retried
const get = f => window.BgPak ? BgPak(f) : fetch2(f).then(r => { if (!r.ok) throw Error('missing ' + f); return r.blob(); });      // BgPak = everything in one file (pak.js)
// a texture is ready at once as a tiny picture (tiny.json); the real one replaces it later, one upload per frame (S.todo)
const BO = { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; S.todo = []; S.wait = 0;
const tex = (f, srgb, st = style) => S.tex[st.base + f] || (S.tex[st.base + f] = (async () => {
  const t = new THREE.Texture(); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(S.aniso, R.capabilities.getMaxAnisotropy()); if (srgb) t.encoding = THREE.sRGBEncoding;
  S.wait++; const big = (st.kit ? getKit('t/' + f + '.webp') : get((st.texBase || st.base) + 't/' + f + '.webp')).then(b => createImageBitmap(b, BO)).then(i => S.todo.push(() => { t.dispose(); t.image = i; t.needsUpdate = true; R.initTexture(t); if (S.texThrottle) S.texDirty = true; else S.dirty = true; S.wait--; }), e => { S.wait--; console.error(e.message); if (!t.image) throw e; });
  if (st.tiny[f]) { t.image = await createImageBitmap(new Blob([Uint8Array.from(atob(st.tiny[f]), c => c.charCodeAt(0))], { type: 'image/webp' }), BO); t.needsUpdate = true; } else await big;
  return t;
})());
const parseBin = b => {
  const hl = new DataView(b).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, hl))), o0 = 4 + hl;
  return { bb: H.bb, s: H.s.map(s => {
    const g = new THREE.BufferGeometry(), p = new Int16Array(b, o0 + s.o[0], s.n * 3), P = new Float32Array(s.n * 3), q = s.uf ? null : new Uint16Array(b, o0 + s.o[2], s.n * 2), Q = s.uf ? new Float32Array(b, o0 + s.o[2], s.n * 2) : new Float32Array(s.n * 2);   // uf = exact UV of the Classic plates
    for (let i = 0; i < P.length; i++) P[i] = p[i] / 32767 * s.r + s.c[i % 3];
    if (q) for (let i = 0; i < Q.length; i++) Q[i] = q[i] / 65535 * s.us[i % 2] + s.u0[i % 2];
    const nb = new Int8Array(b, o0 + s.o[1], s.n * 3), N = new Float32Array(s.n * 3); for (let i = 0; i < N.length; i++) N[i] = nb[i] / 127;
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(Q, 2));
    g.setIndex(new THREE.BufferAttribute(s.w === 2 ? new Uint16Array(b, o0 + s.o[3], s.i) : new Uint32Array(b, o0 + s.o[3], s.i), 1)); return { m: s.m, d: s.d, g };
  }) };
};
const model = n => S.models[n] || (S.models[n] = get((IDX[n] || style).base + 'm/' + n + '.bin').then(b => b.arrayBuffer()).then(parseBin));
const MT = BgMat(U, tex, n => IDX[n] || style), mats = {}, once = (k, f) => mats[k] || (mats[k] = Promise.resolve().then(f));

// ---------------------------------------------------------------- instances
const cube = new THREE.BoxGeometry(1, 1, 1);
const mat = it => {                                                     // = Place.cpp [K] item transform, in the three frame
  const [, p, yaw, e0] = it, e = e0 || {}, sc = e.sc || 1, sy = sc * (e.sy || 1), sz = sc * (e.sz || 1); let X = e.ax, Z = e.az;
  if (!X) { const r = yaw * Math.PI / 180; X = [Math.cos(r), Math.sin(r), 0]; Z = [0, 0, 1]; }
  const Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]];
  return new THREE.Matrix4().set(X[0] * sc, Z[0] * sz, Y[0] * sy, p[0] / 100, X[2] * sc, Z[2] * sz, Y[2] * sy, p[2] / 100, X[1] * sc, Z[1] * sz, Y[1] * sy, p[1] / 100, 0, 0, 0, 1);
};
const hash01 = (x, y, z) => {                                           // = Place.cpp plc_win_hash01: which window is lit
  const r = v => Math.sign(v) * Math.round(Math.abs(v)), m = Math.imul; let h = (m(r(x), 73856093) ^ m(r(y), 19349663) ^ m(r(z), 83492791)) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0; h = m(h, 0x5bd1e995) >>> 0; h = (h ^ (h >>> 15)) >>> 0; return (h & 0xFFFFFF) / 16777216;
};
// extra "tn" = <colour><average of the surface>: the tint is the ratio of both (= PlaceMat.cpp "!cm")
const WHITE = new THREE.Color(1, 1, 1), TN = {}, tint = t => !t ? null : TN[t] || (TN[t] = new THREE.Color().fromArray([0, 2, 4].map(i => Math.min(64, Math.pow(Math.max(1, parseInt(t.substr(i, 2), 16)) / Math.max(1, parseInt(t.substr(i + 6, 2), 16)), 2.2)))));
const add = (g, m, L, o = {}) => {
  const x = new THREE.InstancedMesh(g, m, L.length); L.forEach((q, i) => x.setMatrixAt(i, q)); x.castShadow = !o.nosh; x.receiveShadow = true; x.frustumCulled = false;
  if (o.tn) o.tn.forEach((c, i) => x.setColorAt(i, c || WHITE));            // always: three r147 does not recompile when the colours appear later
  if (o.mir) { x.matrixAutoUpdate = false; x.matrix.copy(MIR); x.matrixWorldNeedsUpdate = true; }   // mirrored copies: the mesh mirrors, three turns the faces
  if (m.userData.depth) x.customDepthMaterial = m.userData.depth; if (o.noAO) x.userData.noAO = 1; if (o.own) x.userData.own = 1; if (o.ro) x.renderOrder = o.ro; scene.add(x); S.inst.push(x);
};
// dust, grass and pebbles along walls and the road (in UE the PCG graph PCG_Okraje; own random numbers, so not the same tufts)
const PR = { dust: [1.0, [-1, 4], [-1, 5], [.8, 1.25], .22, 'Prach', 2], grass: [4.5, [1, 12], [1, 8], [.6, 1.25], .55, 'Trava', 3], stalk: [1.4, [6, 45], [6, 50], [.7, 1.2], .4, 'Steblo', 2], pebbles: [2.4, [5, 34], [5, 42], [.6, 1.3], .3, 'Kamienky', 3] };
const edges = (L, G) => {
  let s = 7; const r = () => (s = s * 48271 % 2147483647) / 2147483647;
  for (const it of L) {
    const side = /Stena/.test(it[0]) ? 'wall' : 'road', X = it[3].ax, Y = [-X[1], X[0]], len = it[3].sy * 100;
    for (const d in (style.verges[side] || {})) {
      const k = style.verges[side][d], q = PR[d]; if (!k || !q) continue;
      const st = 100 / (q[0] * Math.max(k, .5)), of = q[side === 'wall' ? 1 : 2], cut = Math.min(.9, Math.max(.05, q[4] + (1 - k) * .25)), ph = r() * 9;
      for (let t = -len / 2 + st * .3; t < len / 2; t += st) {
        const n = .5 + .5 * Math.sin(t / 60 + ph) * Math.sin(t / 137 + ph * 2); if (n * .6 + r() * .4 < cut) continue;
        const u = t + (r() - .5) * st * .9, v = of[0] + r() * (of[1] - of[0]), c = q[3][0] + r() * (q[3][1] - q[3][0]), a = d === 'dust' ? Math.atan2(X[1], X[0]) : r() * 6.283, ni = 'Ok' + q[5] + '_' + (1 + Math.floor(r() * q[6]));
        (G[ni] = G[ni] || []).push([ni, [it[1][0] + X[0] * v + Y[0] * u, it[1][1] + X[1] * v + Y[1] * u, it[1][2] + (d === 'dust' ? .3 : 0)], a * 57.29578, { sc: c }]);
      }
    }
  }
};
// items grouped by model; an item may carry a copy matrix (it[4], three frame, street.js) and "#m" in the key = mirrored copy (own mesh, see add)
const gather = (pv, wild) => {
  const G = {}, E = [];
  for (const it of pv.items) { const n = it[0].split('/').pop(); if (/OkCiara/.test(n)) E.push(it); else (G[n] = G[n] || []).push(it); }
  edges(E, G);
  if (wild && pv.pcs.length) {                                           // dry grass and stones on the empty ground around
    let s = 11; const r = () => (s = s * 48271 % 2147483647) / 2147483647, P = pv.pcs.map(p => [p[2], p[3], Math.max(p[5], p[6]) / 2 + 420]), cx = P.reduce((a, p) => a + p[0], 0) / P.length, cy = P.reduce((a, p) => a + p[1], 0) / P.length;
    for (let i = 0; i < wild; i++) { const a = r() * 6.2832, d = 700 + 5200 * Math.pow(r(), 1.2), gx = cx + Math.cos(a) * d, gy = cy + Math.sin(a) * d, n = 1 + Math.floor(r() * 5);
      for (let j = 0; j < n; j++) { const x = gx + (r() - .5) * 190, y = gy + (r() - .5) * 190, k = r(), m = k < .5 ? 'OkTrava_' + (1 + Math.floor(r() * 3)) : k < .8 ? 'OkSteblo_' + (1 + Math.floor(r() * 2)) : 'OkKamienky_' + (1 + Math.floor(r() * 3)), c = (k < .8 ? 1 + r() * 1.3 : 1 + r() * 2.5); if (P.some(p => Math.abs(p[0] - x) < p[2] && Math.abs(p[1] - y) < p[2])) continue; (G[m] = G[m] || []).push([m, [x, y, 0], r() * 360, { sc: c }]); } }
  }
  return G;
};
const MIR = new THREE.Matrix4().makeScale(-1, 1, 1);
const realize = async (G, wear, lit, opt) => {
  const J = [], miss = []; let tri = 0, calls = 0, items = 0;
  U.wear.value = [0, 0.25, 0.5, 1, 1.6][wear == null ? 2 : wear];
  for (const key in G) {
    const L = G[key], n = key.replace(/#m$/, ''), mir = n !== key; items += L.length;
    const MM = L.map(q => { const m = mat(q); if (q[4]) m.premultiply(q[4]); if (mir) m.premultiply(MIR); return m; }), tn = L.map(q => tint(q[3] && q[3].tn));
    const FL = { SM_Zn_Okno: [[.02, .025, .03], .06], SM_Zn_Doplnok: [[.35, .3, .25], .8], SM_Zn_Rastlina: [[.06, .12, .03], .8], SM_Zn_Dvere: [[.18, .11, .06], .7] }[n];
    if (FL) { J.push(once(n, () => MT.flat(...FL)).then(m => () => { add(cube, m, MM, { mir }); tri += 12 * L.length; calls++; })); continue; }
    if (n.startsWith('SM_Zn_')) { J.push(once(n, () => MT.box(n)).then(m => { const g = MT.shapeGeo(m.userData.geo); return () => { add(g, m, MM, { tn, mir }); tri += (g.index ? g.index.count : g.attributes.position.count) / 3 * L.length; calls++; }; }, e => { miss.push(n); return () => {}; })); continue; }
    const k = n.replace(/^SM_/, '');
    J.push(model(k).then(async md => {
      const X = [];
      for (const s of md.s) {
        let m, o = { mir }, g = s.g;
        if (/^Ok(Trava|Steblo|Burina|Listie)/.test(k)) { m = await once('plant', MT.plant); o = { nosh: /Steblo/.test(k), noAO: 1, mir }; }
        else if (/^OkPrach/.test(k)) { m = await once('dust', MT.dust); o = { nosh: 1, noAO: 1, ro: 1, mir }; }
        else if (/^OkKam/.test(k)) { m = await once('peb', () => MT.part('T_Cesta')); o = { nosh: 1, noAO: 1, mir }; }
        else if (/glass|flame/.test(s.m) && /Lampas|LampaUlica/.test(k)) m = await once('lamp', MT.lamp);
        else if (/glass/.test(s.m)) {
          m = await once('glass_' + k, () => MT.glass(md.bb)); g = s.g.clone(); o = { own: 1, mir };
          g.setAttribute('lit', new THREE.InstancedBufferAttribute(new Float32Array(L.map(it => { const gv = it[3].gl || 0; return (gv > 1.5 ? hash01(gv, gv * 7, 3) : hash01(...it[1])) * 100 < lit ? 1 : 0; })), 1));
        }
        else if (/voda/.test(s.m)) m = await once('water', MT.water);
        else { m = await once(k + '|' + s.m, () => MT.part(k, s.m)); o = { tn, mir }; }
        X.push([g, m, o]);
      }
      return () => X.forEach(([g, m, o]) => { add(g, m, MM, o); tri += g.index.count / 3 * L.length; calls++; });
    }).catch(e => { miss.push(k); return () => {}; }));
  }
  const done = await Promise.all(J); if (opt.stale && opt.stale()) return false;
  S.inst.forEach(x => { scene.remove(x); if (x.userData.own) x.geometry.dispose(); x.dispose(); }); S.inst = []; S.lpts = []; S.lfor = null; done.forEach(f => f());
  S.stat = { items, tri, calls, miss }; if (miss.length) console.warn('not on the web: ' + miss.join(' ')); R.shadowMap.needsUpdate = true; S.dirty = true;
  const b = new THREE.Box3(), e = new THREE.Matrix4(); for (const key in G) if (key.startsWith('SM_Zn_')) for (const q of G[key]) { const p = new V3(q[1][0] / 100, q[1][2] / 100, q[1][1] / 100); if (q[4]) p.applyMatrix4(q[4]); b.expandByPoint(p); }
  if (opt.box) b.union(opt.box); S.box = b; S.shadow(b); if (!opt.nowarm) await S.warmNew();
  return true;
};
S.shadow = b => {                                                       // the sun's shadow covers the box (a building or the whole street)
  if (b.isEmpty()) return; const r = Math.max(6, b.getSize(new V3()).length() / 2 + 2.5), c = sun.shadow.camera; b.getCenter(S.center); sun.shadow.normalBias = Math.max(0.012, r / 1000);
  Object.assign(c, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 60 + 2 * r }); c.updateProjectionMatrix(); sun.position.copy(S.center).addScaledVector(U.sun.value, 30 + r); sun.target.position.copy(S.center); sun.target.updateMatrixWorld(); R.shadowMap.needsUpdate = true;
};
S.build = (out, opt = {}) => { const pv = out.bld.pv; return realize(gather(pv, S.wild), pv.wear, opt.lit == null ? 60 : opt.lit, opt); };
// a street (street.js): T = [{pv, mats: [{M: Matrix4 template -> world (three frame), mir}], G (filled here, kept by the caller)}], extra = world items (lamps, trees)
S.buildStreet = (T, extra, opt = {}) => {
  const G = {}; let wear = null;
  for (const t of T) { const Gt = t.G || (t.G = gather(t.pv, 0)); if (wear == null) wear = t.pv.wear;
    for (const c of t.mats) for (const n in Gt) { const k = c.mir ? n + '#m' : n, D = G[k] || (G[k] = []); for (const it of Gt[n]) D.push([it[0], it[1], it[2], it[3], c.M]); } }
  for (const it of extra) { const n = it[0].split('/').pop(); (G[n] = G[n] || []).push(it); }
  return realize(G, wear, opt.lit == null ? 60 : opt.lit, opt);
};
S.extra = (k, o) => { const P = S.ex || (S.ex = {}); if (P[k]) { scene.remove(P[k]); P[k].traverse(x => { if (x.geometry && !x.userData.keep) x.geometry.dispose(); }); delete P[k]; } if (o) { P[k] = o; scene.add(o); } R.shadowMap.needsUpdate = true; S.dirty = true; };
S.MT = MT;

// ---------------------------------------------------------------- kit styles (Classic / Navy / Military / Scrap) = the editor's own result:
// Bg.live -> plan.keys {HISM key: [[tx, ty, tz, qx, qy, qz, qw, sx, sy, sz] UE]}, mats {key: {ops, wear, tint}} (Place key_materials), gd / actors
// (doors). Models: out/kit/m (exported from UE, pack_kit.py) or built by the core (Bg.mesh: roofs, ivy, plates with holes ...).
// Materials: out/kit/mats.json (baked from UE, pack_mat.py); op kinds = Place.h MatKind (0 Set, 1 LoadSkip, 2 Mat, 3 Wear, 4 Glow, 5 Glass, 6 TexU, 7 UserImg, 8 Poster).
const MP = '/Game/BuildGen/Mods/SM_HSM_', KB = 'out/kit/';
const WINL = [[1, .8, .55], [.92, .95, 1], [1, .7, .2], [1, .45, .15], [.2, .8, 1], [.25, .45, 1], [.3, 1, .45], [1, .35, .65], [.65, .4, 1], [1, .22, .18]], WSTR = [.35, .7, 1.2, 2, 3.2];
const GLOW = [[.95, .97, 1], [1, .78, .48], [1, .72, .05], [1, .38, .05], [1, .12, .1], [1, .25, .62], [.58, .3, 1], [.2, .42, 1], [0, .75, 1], [.1, 1, .3]];
const PLH = { dark: '/Game/BuildGen/HS12Facade/M_HS12_Ref_Dark', edge: '/Game/BuildGen/HS12Facade/M_HS12_Ref_Steel', armor: '/Game/BuildGen/HS12Facade/Alloy/M_HS12_FormedBlue',
  reveal: '/Game/BuildGen/HS12Facade/RecessedWindows/MI_HS12_WindowReveal', glass: '/Game/BuildGen/HS12Facade/RecessedWindows/M_HS12_RecessedBlackGlass',
  mil_olive: '/Game/BuildGen/Military/MI_MILW_OlivePlate', mil_dark: '/Game/BuildGen/Military/MI_MILW_Dark', mil_gunmetal: '/Game/BuildGen/Military/MI_MILW_Gunmetal' };
// kit packs (pack_kit_bundle.js, docs/web.md section on the first kit build): out/kit/pk/index.json says which pack holds a file; a building asks for
// the packs that hold enough of the models it needs (S.buildKit), files of packs not asked for (or in no pack) come one by one as before
const KP = S.kp = { ix: null, blob: {}, n: { pack: 0, one: 0 } };
S.kitPk = () => KP.p || (KP.p = fetch(KB + 'pk/index.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null).then(j => KP.ix = j && j.files ? j : null));
const pack = n => KP.blob[n] || (KP.blob[n] = fetch2(KB + 'pk/' + n + '.bin?v=' + ((KP.ix.hash || {})[n] || KP.ix.v)).then(r => { if (!r.ok) throw Error('missing pack ' + n); return r.blob(); })
  .then(b => { if (b.size !== KP.ix.packs[n]) throw Error('pack ' + n + ' ' + b.size + ' B, index says ' + KP.ix.packs[n]); return b; }), KP.blob[n].catch(e => console.warn(e.message)), KP.blob[n]);   // never BgPak (pak.js); version in the URL (old cached pack = other URL), wrong size = rejected -> getKit fetches the files one by one
const getKit = rel => { const e = KP.ix && KP.ix.files[rel]; if (!e || !KP.blob[e[0]]) { KP.n.one++; return get(KB + rel); }
  KP.n.pack++; return KP.blob[e[0]].then(b => b.slice(e[1], e[1] + e[2], /\.webp$/.test(rel) ? 'image/webp' : ''), () => (KP.n.pack--, KP.n.one++, get(KB + rel))); };
const kitPacks = paths => { if (!KP.ix) return; const nd = {}, seen = new Set();
  for (const p of paths) { const f = 'm/' + p.split('/').pop() + '.bin', e = KP.ix.files[f]; if (!e || seen.has(f)) continue; seen.add(f); nd[e[0]] = (nd[e[0]] || 0) + e[2]; }
  for (const n in nd) if (n === 'shared' || n === 'hot' || nd[n] >= .2 * (KP.ix.packs[n] || 0)) pack(n); };
const kmodel = path => S.models['k:' + path] || (S.models['k:' + path] = getKit('m/' + path.split('/').pop() + '.bin').then(b => b.arrayBuffer()).then(parseBin));
const gmodel = name => {                                                 // made-to-measure model of the core (UE cm, corner order of the editor)
  if (S.models['g:' + name]) return S.models['g:' + name];
  const h = Bg.mesh(name); if (!h) return null; const s = []; let o = 0, x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  h.slots.forEach((sl, k) => {
    const nv = h.n[k] * 3, P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), Q = new Float32Array(nv * 2), I = new Uint32Array(nv);
    for (let i = 0; i < nv; i++) { const a = (o + i) * 3, x = h.P[a] / 100, y = h.P[a + 2] / 100, z = h.P[a + 1] / 100; P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
      N[i * 3] = h.N[a]; N[i * 3 + 1] = h.N[a + 2]; N[i * 3 + 2] = h.N[a + 1]; Q[i * 2] = h.U[(o + i) * 2]; Q[i * 2 + 1] = h.U[(o + i) * 2 + 1]; I[i] = i;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    o += nv; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(Q, 2)); g.setIndex(new THREE.BufferAttribute(I, 1)); s.push({ m: sl, d: Bg.slotMat[sl.toLowerCase()] || PLH[sl.toLowerCase()] || '', g });
  });
  return S.models['g:' + name] = Promise.resolve({ bb: [[x0, y0, z0], [x1, y1, z1]], s, slots: h.slots, gen: 1 });
};
const WF = [0, .25, .5, 1, 1.6];                                         // Place wear_factor
const opMat = o => { const k = o[1], a = o[2];
  if (k === 3) return '/Game/BuildGen/MI_HI_Plate' + a + (o[3] ? '_' + o[3] : '') + (o[4] === 2 ? '' : '_W' + o[4]);
  if (k === 2) return a[0] === '/' ? a : '/Game/BuildGen/' + a; if (k === 4) return { glow: o[3] }; if (k === 5) return { glass: a }; return a; };
const toM = x => new THREE.Matrix4().compose(new V3(x[0] / 100, x[2] / 100, x[1] / 100), new THREE.Quaternion(-x[3], -x[5], -x[4], x[6]), new V3(x[7], x[9], x[8]));
S.buildKit = async (R, opt = {}) => {
  const P = R.plan, J = [], miss = []; let tri = 0, calls = 0, items = 0; const box = new THREE.Box3(), G = [];
  for (const k in P.keys) { const n = k.split(/[!#@~]/)[0]; G.push([n[0] === '/' ? n : MP + n, k, P.keys[k]]); }
  for (const k in P.gd) { const e = /!e(\d+)/.exec(k); G.push([k.split('!')[0], null, P.gd[k], e ? WF[+e[1]] || 0 : 0]); }   // !e<n> = wear of the door (Place.cpp [D], 20. 12.)
  for (const a of P.actors) G.push([a.mesh, null, [a.xf], WF[a.wear] || 0, a.tint]);   // tint = paint of the Hard sci-fi door (0xRRGGBB sRGB, -1 = texture)
  await S.kitPk(); kitPacks(G.map(g => g[0]).filter(p => Bg.K[p]));
  for (const [path, key, xfs, awk, dtn] of G) {
    const Ms = opt.Ms || (opt.M ? [opt.M] : null);                     // street copies: template -> world matrices (three frame)
    const MM = Ms ? Ms.flatMap(W => xfs.map(x => toM(x).premultiply(W))) : xfs.map(toM); items += MM.length;
    for (const m of MM) box.expandByPoint(new V3().setFromMatrixPosition(m));
    if (opt.mir) MM.forEach(m => m.premultiply(MIR));                   // mirrored copies: like realize (the InstancedMesh carries MIR, see add)
    const src = Bg.K[path] ? kmodel(path) : path.startsWith(MP) ? gmodel(path.slice(MP.length)) : null;
    if (!src) { miss.push(path.split('/').pop()); continue; }
    const me = key && R.mats[key], wk = me ? me.wear : awk || 0, FAR = [[-1e3, -1e3, -1e3], [1e3, 1e3, 1e3]], tint = me && me.tint && me.tint[3] > .5 ? me.tint : null;
    J.push(src.then(async md => {
      const slots = Bg.K[path] ? Bg.K[path][1] : md.slots, X = [];
      for (const s of md.s) {
        const si = slots.indexOf(s.m); let want = s.d, g = s.g, o = {};
        if (me) for (const q of me.ops) { if (q[0] !== si) continue; const w = opMat(q);
          if (typeof w === 'string' && !Bg.T[w]) { if (q[1] === 0) want = s.d; continue; } want = w; }
        let m;
        if (want && want.glow != null) m = await once('glow' + want.glow, () => MT.glow(new THREE.Color().setRGB(...GLOW[want.glow] || GLOW[0]), 1.2));
        else if (want && want.glass != null) {
          const c = /^l(\d+)(?:s(\d))?([ao]?)$/.exec(want.glass);
          if (!c) m = await once('dglass', MT.darkGlass);
          else { m = await once('kglass' + path + want.glass, () => MT.glass(md.bb, WINL[+c[1]] || WINL[0], WSTR[c[2] == null ? 3 : +c[2]] * .6)); g = s.g.clone(); o = { own: 1 };
            g.setAttribute('lit', new THREE.InstancedBufferAttribute(new Float32Array(MM.map((W, i) => { const x = xfs[i % xfs.length]; return c[3] === 'a' ? 1 : c[3] === 'o' ? 0 : hash01(x[0], x[1], x[2]) < .8 ? 1 : 0; })), 1)); }
        }
        else if (/\/MI_Chodnik(Bud|_\w+)$/.test(want || '') || (!Bg.T[want] && /\/Zona\/SM_Zn_\w+_Zem$/.test(path))) m = await once('sciwalk', MT.sciwalk);   // sci-fi sidewalk (world coordinates, view_mat.js)
        else if (want === '/Game/BuildGen/Scrap/M_BG_Scrap') { const k = Math.max(0, me ? me.wear : 0); m = await once('scrap' + k, () => MT.scrap(k)); }
        else if (want && Bg.T[want]) { const w = Bg.T[want].bw && wk > .001 ? wk : 0, dt = /\/MI_HsNavyDoor$/.test(want) && dtn >= 0 ? dtn : -1;
          m = await once('k' + want + (tint ? tint.join() : '') + (w ? '|' + w + path : '') + (dt >= 0 ? '|d' + dt : ''), () => MT.kit(Bg.T[want], tint, w, /PgX_DeckSlab/.test(path) ? FAR : md.bb, /HsNavyDoor/.test(path) ? (/_W$/.test(path) ? 2 : 1) : 0, dt)); }   // decks: no edges (Place BgpTopUv)
        else { m = await once('kmiss', MT.missing); if (want) miss.push(want.split('/').pop()); }
        if (opt.mir) o.mir = 1; X.push([g, m, o]);
      }
      return () => X.forEach(([g, m, o]) => { add(g, m, MM, o); tri += g.index.count / 3 * MM.length; calls++; });
    }).catch(e => { miss.push(path.split('/').pop() + ' ' + e.message); return () => {}; }));
  }
  const done = await Promise.all(J); if (opt.stale && opt.stale()) return false;
  if (opt.dry) return true;                                              // street.js: models and materials loaded, nothing drawn
  if (!opt.keep) S.lpts = [];
  for (const q of P.points || []) { const k = (P.kinds || [])[q[3]]; if (!k || k.sh > .5) continue;   // sh 1 / 2 = lights inside / lighting channel 1 in UE: no shadows / channels here
    const v = new V3(q[0] / 100, q[2] / 100, q[1] / 100); for (const W of opt.Ms || (opt.M ? [opt.M] : [null])) { const w = W ? v.clone().applyMatrix4(W) : v; S.lpts.push({ p: w, k }); } }
  S.lfor = null;
  if (!opt.keep) { S.inst.forEach(x => { scene.remove(x); if (x.userData.own) x.geometry.dispose(); x.dispose(); }); S.inst = []; }
  done.forEach(f => f());
  S.stat = { items, tri, calls, miss }; if (miss.length) console.warn('kit not on the web: ' + [...new Set(miss)].join(' ')); R && (S.lastKit = R);
  if (!box.isEmpty()) box.expandByScalar(1.5); if (opt.box) box.union(opt.box); S.box = box; S.shadow(box); S.dirty = true; if (!opt.nowarm) await S.warmNew();
  return true;
};

// ---------------------------------------------------------------- sky, light, ambient occlusion
// envSky / envGnd / sun colour / exposure were fitted to UE captures (Lvl_PcgGeneratorTest, 10 points, mean error 6 of 255)
const SKY = `vec3 sky(vec3 d, vec3 s) { float y = max(d.y, 0.0), m = max(dot(d, s), 0.0); vec3 c = mix(vec3(0.33, 0.58, 0.82), vec3(0.04, 0.15, 0.36), pow(y, 0.45));
  c = mix(c, vec3(0.62, 0.70, 0.78), exp(-y * 9.0) * 0.7); return c * 1.25 + vec3(1.0, 0.9, 0.75) * (0.35 * pow(m, 6.0) + 0.5 * pow(m, 60.0)); }`;
// far table mountains on the horizon (only with S.init { hills }), two rows, the far one paler
const HILLS = `uniform float hills; float h1(float x) { return fract(sin(x * 127.1) * 43758.5453); } float n1(float x, float p) { float i = floor(x), f = fract(x); f = smoothstep(0.32, 0.68, f); return mix(h1(mod(i, p)), h1(mod(i + 1.0, p)), f); }
vec3 ridge(vec3 c, vec3 v, float n, float k, float hh, vec3 col, vec3 haze) { float a = (atan(v.z, v.x) / 6.2831853 + 0.5) * n, r = (max(n1(a, n) - 0.42, 0.0) * 1.7 + 0.10 * n1(a * 7.0, n * 7.0) + 0.04 * n1(a * 31.0, n * 31.0)) * hh, y = v.y / length(v.xz);
  float side = 0.82 + 0.3 * n1(a * 23.0, n * 23.0); return mix(c, mix(haze, col * side, k * (0.35 + 0.65 * smoothstep(0.0, hh * 0.8, y))), 1.0 - smoothstep(r - 0.0012, r + 0.0012, y)); }`;
const skyMat = env => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { hills: U.hills, sun: U.sun, gnd: U.envGnd, sk: U.envSky, dk: U.domeK },
  vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }',
  fragmentShader: `varying vec3 d; uniform vec3 sun; uniform vec3 gnd; uniform vec3 sk; uniform float dk; ${SKY} ${HILLS}
void main() { vec3 v = normalize(d), c = sky(v, sun); ${env ? 'c = mix(gnd, c * sk, smoothstep(-0.05, 0.02, v.y));' : 'if (hills > 0.5) { vec3 hz = sky(normalize(vec3(v.x, 0.02, v.z)), sun); c = ridge(c, v, 26.0, 0.45, 0.085, vec3(0.42, 0.36, 0.40), hz); c = ridge(c, v, 17.0, 0.75, 0.052, vec3(0.44, 0.30, 0.22), hz); } c *= dk;'} gl_FragColor = vec4(c, 1.0);
${env ? '' : '#include <tonemapping_fragment>\n#include <encodings_fragment>\n'}}` });
const VS = 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const AO_FS = `uniform sampler2D nT; uniform sampler2D dT; uniform mat4 pI; uniform mat4 pr; varying vec2 u;
vec3 vp(vec2 c) { float z = texture2D(dT, c).r; vec4 p = pI * vec4(vec3(c, z) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
void main() {
  float z0 = texture2D(dT, u).r; if (z0 >= 0.99999) { gl_FragColor = vec4(1.0); return; }
  vec3 P = vp(u), N = normalize(texture2D(nT, u).xyz * 2.0 - 1.0), t = normalize(abs(N.y) < 0.9 ? cross(N, vec3(0, 1, 0)) : cross(N, vec3(1, 0, 0))), b = cross(N, t);
  float ph = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853, o = 0.0;
  for (int j = 0; j < 2; j++) {
    float R = j == 0 ? 0.28 : 1.3, oc = 0.0;
    for (int i = 0; i < 12; i++) {
      float f = (float(i) + 0.5) / 12.0, a = ph + float(i) * 2.3999632, rr = sqrt(f); vec3 h = vec3(cos(a) * rr, sin(a) * rr, sqrt(1.0 - f));
      vec3 Q = P + N * 0.01 + (t * h.x + b * h.y + N * h.z) * R * (0.25 + 0.75 * fract(f * 7.0 + ph)); vec4 c = pr * vec4(Q, 1.0); vec2 q = c.xy / c.w * 0.5 + 0.5; if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) continue;
      float sz = vp(q).z; oc += sz - Q.z > 0.008 ? smoothstep(R * 1.6, R * 0.5, abs(P.z - sz)) : 0.0;
    }
    o += oc / 12.0 * (j == 0 ? 0.5 : 0.6);
  }
  gl_FragColor = vec4(vec3(clamp(1.0 - o * 1.15, 0.0, 1.0)), 1.0);
}`;
const BL_FS = `uniform sampler2D aT; uniform sampler2D dT; uniform vec2 px; uniform float nr; uniform float fr; varying vec2 u;
float ld(vec2 c) { float z = texture2D(dT, c).r; return nr * fr / (fr - z * (fr - nr)); }
void main() { float d0 = ld(u), w = 0.0, s = 0.0; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 c = u + vec2(x, y) * px; float k = exp(-abs(ld(c) - d0) / (0.02 * d0)); s += texture2D(aT, c).r * k; w += k; } gl_FragColor = vec4(vec3(s / max(w, 1e-4)), 1.0); }`;
let nRT, aoRT, blRT, aoM, blM, nM, quad, qScene, qCam;
const initAO = () => {
  nM = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide }); qScene = new THREE.Scene(); qCam = new THREE.Camera(); quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; qScene.add(quad); const q = (f, u) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: f, depthTest: false });
  aoM = q(AO_FS, { nT: { value: null }, dT: { value: null }, pI: { value: new THREE.Matrix4() }, pr: { value: new THREE.Matrix4() } });
  blM = q(BL_FS, { aT: { value: null }, dT: { value: null }, px: { value: new THREE.Vector2() }, nr: { value: 1 }, fr: { value: 1 } });
};
const sizeAO = (w, h) => {
  [nRT, aoRT, blRT].forEach(t => t && t.dispose()); const o = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
  nRT = new THREE.WebGLRenderTarget(w, h, o); nRT.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); aoRT = new THREE.WebGLRenderTarget(w, h, o); blRT = new THREE.WebGLRenderTarget(w, h);
  aoM.uniforms.nT.value = nRT.texture; aoM.uniforms.dT.value = blM.uniforms.dT.value = nRT.depthTexture; blM.uniforms.aT.value = aoRT.texture; blM.uniforms.px.value.set(1 / w, 1 / h); U.aoT.value = blRT.texture; 
};

// sun like a UE directional light (pitch, yaw in degrees)
S.sun = (pitch, yaw) => {
  const p = pitch * Math.PI / 180, y = yaw * Math.PI / 180; U.sun.value.set(-Math.cos(p) * Math.cos(y), -Math.sin(p), -Math.cos(p) * Math.sin(y));
  sun.position.copy(S.center).addScaledVector(U.sun.value, 40); sun.target.position.copy(S.center); sun.target.updateMatrixWorld(); R.shadowMap.needsUpdate = true;
  const es = new THREE.Scene(), dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat(true)); dome.material.toneMapped = false; es.add(dome);
  const g = new THREE.PMREMGenerator(R); if (S.env) S.env.dispose(); S.env = g.fromScene(es, 0, 0.1, 100); scene.environment = S.env.texture; g.dispose(); S.dirty = true;
};
S.init = async (canvas, o = {}) => {
  S.aniso = o.aniso || 8; U.hills.value = o.hills ? 1 : 0; S.texBase = o.texBase; if (o.domeK) U.domeK.value = o.domeK; if (o.tint) U.gTint.value.set(...o.tint); if (o.gnd) U.envGnd.value.set(...o.gnd); if (o.sky) U.envSky.value.set(...o.sky); S.wild = o.wild || 0;
  R = S.R = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: !!o.keep, powerPreference: 'high-performance' });
  R.physicallyCorrectLights = true; R.outputEncoding = THREE.sRGBEncoding; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = o.exp || 1.7;
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.shadowMap.autoUpdate = false;
  scene = S.scene = new THREE.Scene(); cam = S.cam = new THREE.PerspectiveCamera(50, 1, 0.1, 400); S.center = new V3(24.5, 3, -25);
  const keys = o.styles || ['western'], dir = o.dir || 'out/';
  await Promise.all(keys.map(async k => { const b = keys.length === 1 && o.base ? o.base : dir + k + '/'; try { const [st, tn] = await Promise.all(['style.json', 'tiny.json'].map(f => fetch(b + f).then(r => r.json())));
    ST[k] = Object.assign(st, { key: k, base: b, tiny: tn, texBase: o.texBase && keys.length === 1 ? o.texBase : o.small ? dir + k + '_512/' : '' }); } catch (e) { console.warn('style ' + k + ' missing'); } }));
  keys.filter(k => ST[k]).reverse().forEach(k => { for (const n in ST[k].tri) IDX[n] = ST[k]; for (const n in ST[k].box) IDX[n] = ST[k]; }); style = S.style = ST[keys.find(k => ST[k])];
  sun = S.light = new THREE.DirectionalLight(0xffffff, o.sun || 8); sun.color.setRGB(1, .875, .539); sun.castShadow = true; sun.shadow.mapSize.set(o.shadow || 4096, o.shadow || 4096); sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.012; sun.shadow.radius = 2;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 80 }); scene.add(sun, sun.target);
  lpool = null; if (o.lights) mkPool();   // app.js (kit styles): all 8 from the start, at 0 they add nothing; other pages only when a plan has lights
  const dome = new THREE.Mesh(new THREE.SphereGeometry(200, 48, 24), skyMat(false)); dome.renderOrder = -1; dome.frustumCulled = false; dome.userData.noAO = 1; scene.add(dome); S.dome = dome;
  const gg = new THREE.PlaneGeometry(800, 800); gg.rotateX(-Math.PI / 2); { const p = gg.attributes.position, uv = gg.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * .22, p.getZ(i) * .22); }
  const gnd = S.ground = new THREE.Mesh(gg, await MT.ground()); gnd.receiveShadow = true; scene.add(gnd);
  initAO(); S.sun(o.pitch || -38, o.yaw == null ? 150 : o.yaw);
};
S.size = (w, h, dpr = 1) => { R.setPixelRatio(dpr); R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); const k = S.aoScale || 1, W = Math.floor(w * dpr), H = Math.floor(h * dpr); sizeAO(Math.ceil(W * k), Math.ceil(H * k)); U.res.value.set(W, H); S.dirty = true; };
// First picture sooner: three r147 compiles the shaders one after another and waits for each (5 s on a weak card). Here a first, dry pass only sends them all
// to the driver, which compiles them side by side (1-2 s); the second pass is then given the finished programs (same order, sources are compared).
// Only materials without a program yet, one object per material and program variant (the rest of the scene is not touched).
S.warm = async () => {
  const gl = R.getContext(), ext = gl.getExtension('KHR_parallel_shader_compile'); if (!ext) return 0;
  const fresh = new Set(), pick = new Map();
  scene.traverse(x => { const m = x.material; if (!m || Array.isArray(m) || R.properties.get(m).programs) return; fresh.add(m);
    const g = x.geometry || {}, a = g.attributes || {}, k = m.id + '|' + !!x.isInstancedMesh + !!x.instanceColor + !!x.isSkinnedMesh + !!a.tangent + !!a.color + Object.keys(g.morphAttributes || {}).length;
    if (!pick.has(k)) pick.set(k, x); });
  S.fresh = fresh; if (!fresh.size) return 0;
  const kids = scene.children, sub = [...kids.filter(x => x.isLight), ...pick.values()], comp = () => { scene.children = sub; try { R.compile(scene, cam); } finally { scene.children = kids; } };
  const O = {}, set = o => { for (const k in o) { O[k] = O[k] || gl[k]; gl[k] = o[k]; } }, undo = () => { for (const k in O) delete gl[k]; }, G = WebGL2RenderingContext.prototype, L = []; let i = 0;
  try {
    set({ createProgram: () => { const p = G.createProgram.call(gl); p._s = []; L.push(p); return p; }, shaderSource: (h, s) => { h._s = s; G.shaderSource.call(gl, h, s); }, attachShader: (p, h) => { p._s.push(h._s); G.attachShader.call(gl, p, h); },
      getProgramParameter: (p, n) => n === gl.LINK_STATUS ? true : 0, getProgramInfoLog: () => '', getShaderInfoLog: () => '', deleteProgram: () => {} });
    comp(); fresh.forEach(m => m.dispose()); undo();
    const t0 = performance.now(); while (performance.now() - t0 < 15000 && !L.every(p => gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR))) await new Promise(r => setTimeout(r, 15));
    const skip = new Set();
    set({ createProgram: () => { const p = i < L.length ? L[i++] : G.createProgram.call(gl); p._n = []; return p; }, shaderSource: (h, s) => { h._s = s; }, compileShader: () => {}, attachShader: (p, h) => { (p._n = p._n || []).push(h); },
      linkProgram: p => { if (p._s && p._n.length === p._s.length && p._n.every((h, j) => h._s === p._s[j])) { skip.add(p); return; }
        (gl.getAttachedShaders(p) || []).forEach(h => G.detachShader.call(gl, p, h)); p._n.forEach(h => { G.shaderSource.call(gl, h, h._s); G.compileShader.call(gl, h); G.attachShader.call(gl, p, h); }); G.linkProgram.call(gl, p); } });
    comp(); undo(); for (let j = i; j < L.length; j++) G.deleteProgram.call(gl, L[j]);   // not taken by the second pass (a frame drawn in between compiled them anew)
    return L.length + '/' + skip.size;
  } catch (e) { undo(); fresh.forEach(m => m.dispose()); console.error('warm ' + e.stack); return -1; }
};
// after a build (realize, S.buildKit): new shaders compile side by side while the old picture stays on the canvas (app.js draws nothing while S.hold)
// Then the meshes with new models or materials are drawn a few at a time into a tiny target (buffer uploads, per-object setup), so the first real frame is not one long freeze.
let warmQ = Promise.resolve(), preRT = null; const upG = new WeakSet();
const preload = async () => {
  const F = S.fresh || new Set(), L = scene.children.filter(x => x.isInstancedMesh && x.visible && !x.userData.up && (!upG.has(x.geometry) || F.has(x.material))); S.fresh = null; if (!L.length) return 0;   // new models or new materials only
  const lit = scene.children.filter(x => x.isLight), nu = R.shadowMap.needsUpdate, rt = preRT || (preRT = Object.assign(new THREE.WebGLRenderTarget(4, 4, { encoding: THREE.sRGBEncoding }), { isXRRenderTarget: true })); let i = 0, n = 0;   // XR flag: three r147 then keeps the canvas output encoding (= the same programs as on screen)
  try {
    while (i < L.length) { const sub = []; let b = 0;
      while (i < L.length && sub.length < 120 && b < 2.5e6) { const x = L[i++], g = x.geometry; if (x.parent !== scene) continue; sub.push(x);   // removed by a rebuild during a pause
        x.userData.up = 1; b += x.instanceMatrix.array.byteLength;
        if (!upG.has(g)) { upG.add(g); for (const k in g.attributes) b += g.attributes[k].array.byteLength; if (g.index) b += g.index.array.byteLength; } }
      if (!sub.length) continue; const kids = scene.children; scene.children = [...lit, ...sub];                                   // = S.render: normal pass (for the AO), the sun's shadow (only when it is redrawn anyway), the picture
      try { if (nRT) { scene.overrideMaterial = nM; R.shadowMap.needsUpdate = false; R.setRenderTarget(nRT); R.render(scene, cam); scene.overrideMaterial = null; }   // no nRT before the first S.size
        R.shadowMap.needsUpdate = nu; R.setRenderTarget(rt); R.render(scene, cam); } finally { scene.overrideMaterial = null; scene.children = kids; R.setRenderTarget(null); } n++;
      await new Promise(r => setTimeout(r));
    }
  } finally { R.shadowMap.needsUpdate = nu; }
  return n;
};
S.hold = 0; S.warmNew = () => warmQ = warmQ.then(async () => { S.hold++; const t0 = performance.now(); try { S.warmRes = await S.warm(); const t1 = performance.now(); S.preN = await preload(); S.warmT = [Math.round(t1 - t0), Math.round(performance.now() - t1)]; } catch (e) { console.error(e); } finally { S.hold--; S.dirty = true; S.warmMs = performance.now() - t0; } });
S.pump = ms => { const t0 = performance.now(); while (S.todo.length && performance.now() - t0 < ms) S.todo.shift()(); };
// Light pool like ABuildGenLightPool (UE): the plan's light points stay data, a few real point lights follow the camera and light the nearest
// points inside their kind's draw distance, fading out over the last Fade cm. Candelas 1 : 1 (the sun is 8 lux in UE and here). Kit styles only.
S.lpts = []; const LPOOL = 8; let lpool = null;
const mkPool = () => { lpool = []; for (let i = 0; i < LPOOL; i++) { const l = new THREE.PointLight(0xffffff, 0, 1, 2); l.castShadow = false; scene.add(l); lpool.push(l); } };
const lights = () => {
  if (!S.lpts.length && !lpool) return;
  if (!lpool) mkPool();
  const c = cam.position, key = S.lpts.length + ':' + c.x.toFixed(1) + ',' + c.y.toFixed(1) + ',' + c.z.toFixed(1); if (S.lfor === key) return; S.lfor = key;
  const cand = [];
  for (const q of S.lpts) { const d = q.p.distanceTo(c), dr = (q.k.draw || 4000) / 100; if (d < dr) cand.push([d, q, dr]); }
  cand.sort((a, b) => a[0] - b[0]);
  lpool.forEach((l, i) => { const e = cand[i]; if (!e) { l.intensity = 0; return; }   // stays visible: a change of the light count recompiles every shader
    const [d, q, dr] = e, fd = Math.max((q.k.fade || 1000) / 100, 1e-3), f = Math.min(1, Math.max(0, (dr - d) / fd));
    l.position.copy(q.p); l.color.setRGB(q.k.col[0], q.k.col[1], q.k.col[2]); l.distance = q.k.rad / 100; l.intensity = q.k.cd * f; });
};
S.render = () => {
  lights(); cam.updateMatrixWorld(); S.dome.position.copy(cam.position); const hid = []; scene.traverse(x => { if (x.userData.noAO) { x.visible = false; hid.push(x); } });
  scene.overrideMaterial = nM; R.setRenderTarget(nRT); R.setClearColor(0x8080ff, 1); R.clear(); R.render(scene, cam); scene.overrideMaterial = null; hid.forEach(x => x.visible = true);
  aoM.uniforms.pr.value.copy(cam.projectionMatrix); aoM.uniforms.pI.value.copy(cam.projectionMatrixInverse); quad.material = aoM; R.setRenderTarget(aoRT); R.render(qScene, qCam);
  blM.uniforms.nr.value = cam.near; blM.uniforms.fr.value = cam.far; quad.material = blM; R.setRenderTarget(blRT); R.render(qScene, qCam); R.setRenderTarget(null); R.render(scene, cam);
};
// camera like in UE: position cm, pitch / yaw in degrees, horizontal field of view
S.ueCam = (x, y, z, pitch, yaw, hfov = 90) => {
  const p = pitch * Math.PI / 180, w = yaw * Math.PI / 180; cam.position.set(x / 100, z / 100, y / 100); cam.up.set(0, 1, 0);
  cam.lookAt(cam.position.x + Math.cos(p) * Math.cos(w), cam.position.y + Math.sin(p), cam.position.z + Math.cos(p) * Math.sin(w)); cam.fov = 2 * Math.atan(Math.tan(hfov * Math.PI / 360) / cam.aspect) * 180 / Math.PI; cam.updateProjectionMatrix(); S.dirty = true;
};
})();
