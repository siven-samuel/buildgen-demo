// demo.js - the demo page for Fab (docs/web.md): state -> building document -> generator core (WebAssembly) -> view.js
{
const FAB_URL = '';                                                       // link of the product on Fab; empty = "Coming soon"
const $ = i => document.getElementById(i), S = BgView, P = window.BgDemo = { err: [] };
addEventListener('error', e => P.err.push(e.message)); addEventListener('unhandledrejection', e => P.err.push('' + (e.reason && e.reason.stack || e.reason)));

// seeds: piece ids that give this kind of house at every size (seeds.js); f = allowed floors, sign = the name board
const A = [5, 15, 19, 34, 52, 61, 67, 71, 74, 91, 96], B = [0, 4, 12, 14, 18, 20, 26, 27, 33, 36, 41, 42], H = [8, 38, 45, 48, 57, 60, 62, 73, 80, 83], D = [3, 6, 8, 22, 28, 49, 55, 56, 64, 69], O = [9, 11, 13, 21, 30, 31, 32, 37, 43, 46, 53, 63], K = [1, 7, 17, 23, 24, 35, 40, 44, 50, 54, 58], N = [2, 10, 16, 25, 29, 39, 51, 59, 70, 75, 76];
const TYPES = { saloon: ['Saloon', A, [1, 2], 'saloon'], store: ['General store', B, [1, 3], 'store'], hotel: ['Hotel', H, [2, 3], 'hotel'], bank: ['Bank', K, [1, 3], 'bank'], sheriff: ['Sheriff', K, [1, 3], 'sheriff'], post: ['Post office', O, [1, 3], 'post'], barber: ['Barber', O, [1, 3], 'barber'], smith: ['Blacksmith', D, [1, 1], 'smith'], livery: ['Livery stable', D, [1, 1], 'livery'], house: ['House', N, [1, 3], ''] };
const SIGNS = ['saloon', 'silver', 'store', 'feed', 'hotel', 'rooms', 'smith', 'livery', 'post', 'barber', 'bank', 'sheriff'];
const SL = [['w', 'Width', 5, 16, .5, v => v + ' m'], ['d', 'Depth', 6, 14, .5, v => v + ' m'], ['f', 'Floors', 1, 3, 1, v => v], ['wear', 'Weathering', 0, 4, 1, v => ['New', 'Light', 'Used', 'Old', 'Neglected'][v]], ['lit', 'Lit windows', 0, 100, 5, v => v + ' %'], ['props', 'Barrels, benches, tools', 0, 100, 10, v => v + ' %']];
const START = { type: 'hotel', n: 0, w: 11, d: 11, f: 2, fw: 2, wear: 1, lit: 60, props: 50, roof: '', srfW: '', tintW: '', srfR: '', tintR: '', mode: 'one' };
// neighbours of the street view (the visitor's house goes first in the document, so it keeps its look; two houses of one kind would lose the sign): [type, seed no., width, depth, floors]
const ROW = [['store', 1, 9, 11, 2], ['bank', 2, 8, 10, 1], null, ['hotel', 1, 13, 11, 3], ['smith', 3, 10, 10, 1]], ALT = ['post', 3, 10, 11, 2];
let st = { ...START }, past = [];

const piece = (q, x) => {
  const T = TYPES[q.type], sid = T[1][q.n % T[1].length], p = { id: 'w' + sid, t: 'box', x, y: -q.d, z: 0, l: q.w, w: q.d, h: 3.6 + 3.2 * (q.f - 1), top: 'grey', rail: false, dop: {} };
  if (T[3]) SIGNS.forEach(s => p.dop['SM_WsNapis_' + s] = s === T[3] ? 100 : 0);
  if (q.props !== 50) Object.assign(p.dop, { pri_stene: q.props, pri_ceste: q.props, na_stene: q.props });
  if (q.roof) p.roof = q.roof; for (const k of ['srfW', 'tintW', 'srfR', 'tintR']) if (q[k]) { p[k] = q[k]; p.srfS = S.style.id; }
  return p;
};
const doc = () => {
  const L = []; if (st.mode === 'one') L.push(piece(st, 0));
  else { let x = 0; ROW.forEach(r0 => { const r = r0 && TYPES[r0[0]][1] === TYPES[st.type][1] ? ALT : r0, q = r ? { type: r[0], n: r[1], w: r[2], d: r[3], f: r[4], props: 50 } : st; r ? L.push(piece(q, x)) : L.unshift(piece(q, x)); x += q.w + 1.5; }); }
  return { v: 1, name: 'Demo', units: 'm', grid: 1, size: 60, axes: '', count: L.length, pieces: L, style: 0, styleAll: false, eqPlates: false, navyPlate: 0, navyTrim: 0, navyWin: -1, plOff: false, plVar: 60, plOmit: 10, plThick: 1, plSize: 0, plWear: st.wear, ivy: null, pipeD: null, winN: null, winVar: null, winH: null, winW: null, cabAmt: 50, pipeW: 40, grAmt: 0, grSz: 100, grZone: 0, grSet: 'grafity', winGl: 'l0s3p' + st.lit, stPl: S.style.id, updated: '' };
};

// ---------------------------------------------------------------- build: only the newest state counts
let skip = 0, run = 0, busy = false, again = false, C, want = null, lastMove = -1e9, R0 = 0;
const focus = () => { const b = S.box, s = b.getSize(new THREE.Vector3()); return { c: new THREE.Vector3((b.min.x + b.max.x) / 2, Math.max(1.5, s.y * .42), (b.min.z + b.max.z) / 2), r: Math.hypot(s.x, s.y, s.z) / 2 }; };
const build = async () => {
  if (busy) { again = true; return; } busy = true;
  try {
    skip = 3; const t0 = performance.now(), nm = Object.keys(S.models).length, out = await Bg.convert(P.doc = doc()), id = ++run, ok = await S.build(out, { lit: st.lit, stale: () => id !== run }), ms = performance.now() - t0; P.ms = ms;
    if (ok) { const f = focus(), k = R0 && C ? f.r / R0 : 0; R0 = f.r; if (C) { if (k) want = { c: f.c, d: S.cam.position.distanceTo(C.target) * k }; else view(); }
      $('stat').hidden = false; $('stat').textContent = `${S.stat.items.toLocaleString('en')} parts` + (nm === Object.keys(S.models).length ? `, rebuilt in ${Math.round(ms)} ms` : ''); }
  } finally { busy = false; if (again) { again = false; build(); } }
};
const view = () => {
  const f = focus(), b = S.box, t = new THREE.Vector3(), dir = new THREE.Vector3(1, .13, st.mode === 'one' ? -.62 : -.5).normalize(); want = null;
  C.target.copy(f.c);
  for (let d = 5; d < 110; d *= 1.04) { S.cam.position.copy(f.c).addScaledVector(dir, d); S.cam.lookAt(f.c); S.cam.updateMatrixWorld(); let ok = true; for (let i = 0; i < 8; i++) { t.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(S.cam); if (Math.abs(t.x) > .88 || Math.abs(t.y) > .84) ok = false; } if (ok) break; }
  C.update(); move();
};
const move = () => { lastMove = performance.now(); S.dirty = true; };

// ---------------------------------------------------------------- controls
const set = (o, keep) => { if (!keep) past.push({ ...st }), past.length > 100 && past.shift(); Object.assign(st, o); const r = TYPES[st.type][2]; if ('f' in o) st.fw = o.f; st.f = Math.min(r[1], Math.max(r[0], st.fw)); show(); move(); build(); };
const btns = (id, L, k) => { $(id).innerHTML = ''; for (const [v, t, f] of L) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.dataset.v = v; b.title = t; b.onclick = () => set({ [k || id]: v }); if (f) f(b); $(id).append(b); } };
const show = () => {
  for (const id of ['type', 'roof', 'srfW', 'tintW', 'srfR', 'tintR', 'mode']) for (const b of $(id).children) b.setAttribute('aria-pressed', b.dataset.v === st[id]);
  const r = TYPES[st.type][2]; for (const [k, , , , , f] of SL) { const e = $('s_' + k); if (k === 'f') { e.min = r[0]; e.max = Math.max(r[1], r[0] + .001); e.disabled = r[0] === r[1]; } e.value = st[k]; $('o_' + k).textContent = f(st[k]); }
  $('undo').disabled = !past.length;
};
const ui = () => {
  btns('type', Object.entries(TYPES).map(([k, t]) => [k, t[0], b => b.onclick = () => set({ type: k, n: 0 })]));
  btns('roof', [['', 'Pitched'], ['flat', 'Flat']]); btns('mode', [['one', 'One house'], ['row', 'Whole street']]);
  const Q = S.style.surfaces, auto = ['', 'Auto', b => b.classList.add('auto')], img = x => [x.k, x.n, b => b.style.backgroundImage = `url(data:image/jpeg;base64,${x.img})`], dot = x => [x.c, x.n, b => { b.classList.add('dot'); b.style.background = '#' + x.c; }], none = ['', 'No paint', b => b.classList.add('dot', 'auto')];
  btns('srfW', [auto, ...Q.walls.map(img)]); btns('srfR', [auto, ...Q.roof.map(img)]); btns('tintW', [none, ...Q.tints.map(dot)]); btns('tintR', [none, ...Q.tints_roof.map(dot)]);
  $('sl').innerHTML = SL.map(([k, t, a, b, s]) => `<label for="s_${k}"><span>${t}</span><output id="o_${k}"></output><input type="range" id="s_${k}" min="${a}" max="${b}" step="${s}"></label>`).join('');
  for (const [k] of SL) { const e = $('s_' + k); let first = true; e.oninput = () => { set({ [k]: +e.value }, !first); first = false; }; e.onchange = () => { first = true; }; }
  $('mix').onclick = () => set({ n: st.n + 1 }); $('undo').onclick = () => { if (!past.length) return; st = past.pop(); show(); move(); build(); }; $('cam').onclick = view;
  if (!FAB_URL) $('about').append(' Coming soon to Fab.');
  if (FAB_URL) { $('buy').href = FAB_URL; $('buy').textContent = 'Get it on Fab'; }
  const m = $('mode').children; m[0].addEventListener('click', () => R0 = 0); m[1].addEventListener('click', () => R0 = 0);
  show();
};

// ---------------------------------------------------------------- drawing: less pixels while something moves (as much as this graphics card can do), full quality when still
let cur = '', k = 1, tl = 0, av = 0, an = 0, adj = 0, drop = 0, nth = 0;   // k starts at the screen's own pixels (sharp), drops below only on a slow card
const loop = t => {
  requestAnimationFrame(loop); if (P.hold || S.hold) return; const V = $('view'), w = V.clientWidth, h = V.clientHeight; if (!w || !h) return;
  if (want) { const q = .2, d = S.cam.position.clone().sub(C.target), l = d.length(); C.target.lerp(want.c, q); S.cam.position.copy(C.target).addScaledVector(d.normalize(), l + (want.d - l) * q); if (C.target.distanceTo(want.c) < .01 && Math.abs(l - want.d) < .02) want = null; move(); }
  C.update(); const mv = t - lastMove < 180 || S.todo.length > 0, full = Math.min(2, Math.max(1, Math.sqrt(4e6 / (w * h)))), dpr = mv ? Math.max(.4, Math.min(devicePixelRatio, 2) * k) : full, key = [w, h, dpr.toFixed(3), mv].join();
  if (key !== cur && (S.dirty || !mv)) { const s = cur.split(','); cur = key; S.size(w, h, dpr); an = 0; if (+s[0] !== w || +s[1] !== h) S.dirty = true; }
  if (!S.dirty && !S.todo.length) { tl = 0; return; }
  if (S.todo.length) { const user = t - lastMove < 180; S.pump(user ? 8 : 30); if (!user && S.todo.length && ++nth % 6) return; }
  S.dirty = false; S.render();
  if (skip) skip--; else if (mv && tl && t - tl < 150 && !S.todo.length) { const dt = t - tl; av = an++ ? av * .85 + dt * .15 : dt; P.av = av;   // one step per 0.6 s at most, up again only 2 s after a drop (a resize costs a frame)
    if (an >= 8 && t - adj > 600) { if (av > 30 && k > .4) { k = Math.max(.4, k * .85); adj = drop = t; an = 0; } else if (av < 17.5 && k < 1 && t - drop > 2000) { k = Math.min(1, k / .85); adj = t; an = 0; } } }
  tl = t;
};
(async () => {
  const small = matchMedia('(max-width:820px)').matches || (navigator.deviceMemory || 8) < 4, bar = v => $('bar').value = v;
  try {
    S.aoScale = .5; const T = P.T = [performance.now() | 0], mk = () => T.push(performance.now() | 0); await Promise.all([Bg.load().then(() => bar($('bar').value + .45)), S.init($('c'), { texBase: small ? 'out/western_512/' : '', shadow: small ? 2048 : 4096, aniso: small ? 4 : 8, pitch: -36, yaw: 203, exp: 1.1, sun: 5.6, domeK: .47, hills: 1, tint: [.47, .42, .39], wild: small ? 60 : 130, gnd: [.72, .58, .45], sky: [2.1, 1.55, 1.2] }).then(() => bar($('bar').value + .35))]);
    mk(); $('msg').textContent = 'Building the house'; S.cam.fov = 38; ui(); const V = $('view'); S.size(V.clientWidth, V.clientHeight, 1);
    C = P.C = new THREE.OrbitControls(S.cam, $('c')); Object.assign(C, { enableDamping: true, dampingFactor: .12, enablePan: false, maxPolarAngle: 1.53, minDistance: 4, maxDistance: 120 }); C.addEventListener('change', move); C.addEventListener('start', () => want = null);
    mk(); await build(); mk(); bar(.9); P.warm = S.warmRes; mk(); S.render(); mk(); bar(1); requestAnimationFrame(loop); $('load').classList.add('off'); P.ready = true;
  } catch (e) { P.err.push('' + e.stack); $('msg').textContent = 'This demo could not start here. It needs a browser with WebGL 2.'; $('bar').hidden = true; }
})();
Object.assign(P, { set, state: () => st, build, view, k: () => k });
}
