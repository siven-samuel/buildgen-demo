// app.js - the real plugin panel (iframe) + the generator in WebAssembly + the 3D view (docs/web.md)
{
const $ = i => document.getElementById(i), S = BgView; let C, cur = null, next = null, busy = false, out = null, fitted = '';
const KEY = 'bg-web-docs', STY = ['western', 'stredovek', 'viktoriansky', 'rimsky', 'egypt', 'priroda'];
const stored = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
// buildings: the visitor's own (localStorage) or the samples (samples.json, one per style); "Reset" in the page = localStorage.removeItem(KEY)
const A = window.BgApp = { err: [], docs: async () => A.D = stored() || await fetch('samples.json').then(r => r.json()),
  ver: {}, thumbs: {}, mode: 'bld', isKit: d => !(d.stPl >= 20 && d.stPl <= 24),
  save: (id, d) => { A.D = A.D || {}; if (d) A.D[id] = d; else delete A.D[id]; A.ver[id] = (A.ver[id] || 0) + 1; try { localStorage.setItem(KEY, JSON.stringify(A.D)); } catch (e) { A.err.push('save ' + e.message); } }, styles: () => A.sty, dop: id => out && out.id === id ? out.bld.pv.zacc || {} : {}, select: L => { A.sel = L; px.show(); },
  live: (id, d) => { if (!d) return; next = [id, d]; pump(); },
  // the panel's Streets tab = editmode(0) (street.js draws the city), any other tab or editing a copy = editmode(1) (one building)
  setMode: m => { if (m === A.mode || !A.ready) return; A.mode = m;
    if (m === 'street') { px.set([]); ln.help('{}'); S.inst.forEach(x => x.visible = false); A.st.enter(); }
    else { A.st.leave(); ln.help('{}'); fitted = ''; if (!next && cur) next = cur; pump(); } } };
addEventListener('unhandledrejection', e => A.err.push('' + (e.reason && e.reason.stack || e.reason)));
const pump = async () => { if (busy || !A.ready || A.mode === 'street') return; busy = true;
  while (next && A.mode !== 'street') { const [id, d] = next; next = null; cur = [id, d]; try { const t0 = performance.now();
    if (A.isKit(d)) {                                                  // Classic / Navy / Military / Scrap = the editor's live preview + place (bg_live)
      if (!Bg.K) $('msg').textContent = 'Loading the kit modules…'; await Bg.kit(); const R = await Bg.live(d, id); if (R.err) throw Error(R.err);
      out = { id, bld: { pv: { pcs: R.pcs, zacc: R.zacc || {} } } }; A.kitOut = R; await S.buildKit(R); px.set(R.pcs || []); A.ms = performance.now() - t0;
      $('msg').textContent = `${S.stat.items.toLocaleString('en')} parts, rebuilt in ${Math.round(A.ms)} ms` + (S.stat.miss.length ? ` (${new Set(S.stat.miss).size} not on the web yet)` : '');
      ln.built(id); A.thumbFor = id; continue; }
    out = await Bg.convert(d); if (out) out.id = id; const pv = out && out.bld && out.bld.pv; if (pv) { const lit = /p(\d+)/.exec(d.winGl || ''); await S.build(out, { lit: lit ? +lit[1] : 60 }); px.set(pv.pcs || []); A.ms = performance.now() - t0; $('msg').textContent = `${S.stat.items.toLocaleString('en')} parts, rebuilt in ${Math.round(A.ms)} ms`; ln.built(id); A.thumbFor = id; } } catch (e) { A.err.push('' + e.stack); $('msg').textContent = 'This shape or style is not on the web yet'; } }
  busy = false; };
const aim = () => { const b = S.box; if (C && !b.isEmpty()) { C.target.set((b.min.x + b.max.x) / 2, b.max.y * .42, (b.min.z + b.max.z) / 2); S.dirty = true; } };
// ---------------------------------------------------------------- the panel and the 3D view = one workplace (like the panel and the Unreal map, docs/web.md "Panel a náhľad"):
// help = ghost of the part being placed, openings and no-window walls (JSON of the panel, colours = BuildGenHelpers.cpp), ray / tap = the mouse over the
// 3D view (the panel decides where the part goes), cameras: the side the visitor touched last leads (own), the other one follows.
const ln = (() => {
  const L = { own: 'panel', place: false }, pan = () => $('p').contentWindow.__bg, V = THREE.Vector3; let grp = null, b0 = 30;
  const col = h => new THREE.Color(h).convertSRGBToLinear(), mk = (f, a, l) => [new THREE.MeshBasicMaterial({ color: col(f), transparent: true, opacity: a / 255, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), new THREE.LineBasicMaterial({ color: col(l), transparent: true, opacity: .96, depthTest: false, toneMapped: false })];
  const K = { 0: mk(0xffeca0, 110, 0xffc828), 1: mk(0x6ebeff, 115, 0x2896ff), 2: mk(0xffbe5f, 105, 0xffda96), 3: mk(0xeb2d2d, 80, 0xff3c3c), 4: mk(0xffffff, 135, 0x00b9ff), 5: mk(0x5ae678, 120, 0x82ffa0) };
  const P3 = (x, y, z) => new V(b0 - y, z, x - b0);                    // panel (x, y, z up, m) -> page (three)
  const put = (g, k, p, ry) => { const f = new THREE.Mesh(g, K[k][0]), e = new THREE.LineSegments(new THREE.EdgesGeometry(g, 20), K[k][1]); f.renderOrder = 8; e.renderOrder = 9; for (const o of [f, e]) { o.position.copy(p); o.rotation.y = ry || 0; grp.add(o); } };
  L.help = j => {
    if (grp) { S.scene.remove(grp); grp.traverse(x => x.geometry && x.geometry.dispose()); grp = null; S.dirty = true; }
    let H; try { H = JSON.parse(j || '{}'); } catch (e) { return; } if (A.mode !== 'bld' || !(H.g || H.q || H.m)) return;
    b0 = H.b0 || b0; grp = new THREE.Group();
    for (const [x, y, z, l, w, h] of H.g || []) put(new THREE.BoxGeometry(w + .02, h + .02, l + .02), 0, P3(x + l / 2, y + w / 2, z + h / 2));
    for (const [f, cx, cy, cz, w, h, k, rd] of H.q || []) { const n = [[1, 0], [-1, 0], [0, 1], [0, -1]][f], nx = -n[1], nz = n[0], p = P3(cx, cy, cz); p.x += nx * .3; p.z += nz * .3;
      put(rd ? new THREE.CircleGeometry(w / 2, 40) : new THREE.PlaneGeometry(w, h), K[k] ? k : 0, p, Math.atan2(nx, nz)); }
    for (const [t, e] of H.m || []) { const G = a => { const q = new Float32Array(a.length); for (let i = 0; i < a.length; i += 3) { q[i] = b0 - a[i + 1]; q[i + 1] = a[i + 2]; q[i + 2] = a[i] - b0; } return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(q, 3)); };
      const f = new THREE.Mesh(G(t), K[0][0]), l = new THREE.LineSegments(G(e), K[0][1]); f.renderOrder = 8; l.renderOrder = 9; grp.add(f, l); }
    grp.traverse(x => x.userData.noAO = 1); S.scene.add(grp); S.dirty = true;
  };
  const ray = e => { const q = $('c').getBoundingClientRect(), rc = new THREE.Raycaster(); rc.setFromCamera({ x: (e.clientX - q.left) / q.width * 2 - 1, y: -(e.clientY - q.top) / q.height * 2 + 1 }, S.cam); const o = rc.ray.origin, d = rc.ray.direction; return [o.x * 100, o.z * 100, o.y * 100, d.x, d.z, d.y]; };
  let ev = null, over = false; const ok = () => A.ready && A.mode === 'bld' && pan() && pan().viewRay;
  const send = () => { const e = ev; ev = null; if (e && over && ok()) pan().viewRay(...ray(e)); };
  $('view').addEventListener('pointermove', e => { over = true; if (e.buttons || e.pointerType === 'touch') return; if (!ev) requestAnimationFrame(send); ev = e; }, true);
  $('view').addEventListener('pointerleave', () => { over = false; if (ok()) pan().viewRay(null); });
  L.sure = e => { if (ok()) pan().viewRay(...ray(e)); return L.place; };   // before a press: does a click place (a tool is chosen) or select?
  L.tap = e => { if (ok()) pan().viewTap(...ray(e), e.shiftKey); };
  // ---- cameras. Distance so that the smaller side of the picture shows the same size in both (the two canvases have other proportions)
  const half = (v, a) => Math.min(v, v * a), vt = () => Math.tan(S.cam.fov * Math.PI / 360), pa = () => { const c = $('p').contentDocument.getElementById('cv'); return c && c.clientHeight ? c.clientWidth / c.clientHeight : 1; }, PV = Math.tan(21 * Math.PI / 180);   // panel: fov 42
  const k = () => half(PV, pa()) / half(vt(), S.cam.aspect); let inPan = false;
  L.setView = j => { if (inPan || !C || L.own !== 'panel' || A.mode !== 'bld') return; let H; try { H = JSON.parse(j); } catch (e) { return; } b0 = H.b0; const t = P3(...H.t), p = P3(...H.p).sub(t).multiplyScalar(k()).add(t);
    C.target.copy(t); S.cam.position.copy(p); C.update(); S.dirty = true; };
  L.push = () => { if (L.own !== 'view' || A.mode !== 'bld' || !pan() || !pan().camSet) return; const D = pan().doc; if (!D) return; b0 = (D.size || 40) / 2; const t = C.target, p = S.cam.position.clone().sub(t).divideScalar(k()).add(t);
    inPan = true; try { pan().camSet(p.z + b0, p.y, b0 - p.x, t.z + b0, t.y, b0 - t.x); } finally { inPan = false; } };
  for (const n of ['pointerdown', 'wheel']) $('c').addEventListener(n, () => { L.own = 'view'; }, { capture: true, passive: true });
  L.built = id => { if (fitted !== id) { fitted = id; fit(); L.own = 'view'; L.push(); } S.dirty = true; const w = pan(); if (w && w.accCnt && out) w.accCnt(id, out.bld.pv.zacc || {}); };   // counts of the accessories after every build (BuildGenEditor does the same)
  return L;
})();
const fit = () => { aim(); const r = S.box.getSize(new THREE.Vector3()).length(); S.cam.position.copy(C.target).add(new THREE.Vector3(1, .3, -.62).normalize().multiplyScalar(r * 1.15)); C.update(); };
$('bar').onpointerdown = e => { $('bar').setPointerCapture(e.pointerId); $('p').style.pointerEvents = 'none'; $('bar').onpointermove = m => { document.body.style.gridTemplateColumns = `${Math.max(200, m.clientX)}px 6px minmax(0,1fr)`; S.dirty = true; }; $('bar').onpointerup = () => { $('bar').onpointermove = null; $('p').style.pointerEvents = ''; }; };
// ---------------------------------------------------------------- module boxes (= UE proxies, docs/buildgen.md "Zástupcovia"): click selects, drag moves (Alt = copy),
// arrows / PageUp / PageDown move by 0.5 m, Delete removes; the panel does the edit (window.__bg.applyProxy / selectIds / nudge / proxyDel), then a rebuild
const px = (() => {
  const V = THREE.Vector3, P = { L: [], grp: null }, pan = () => $('p').contentWindow.__bg, b64 = o => btoa(unescape(encodeURIComponent(JSON.stringify(o))));
  const box = q => new THREE.Box3().setFromCenterAndSize(new V(q[2] / 100, q[4] / 100, q[3] / 100), new V(q[5] / 100, q[7] / 100, q[6] / 100));
  const lm = new THREE.LineBasicMaterial({ color: 0xff8a1a, depthTest: false, transparent: true, opacity: .95, toneMapped: false }), lh = new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: .45, toneMapped: false });
  P.set = L => { P.L = L; P.show(); };
  P.show = (off = null) => {
    if (P.grp) { S.scene.remove(P.grp); P.grp.traverse(x => x.geometry && x.geometry.dispose()); }
    const g = P.grp = new THREE.Group(); g.userData.noAO = 1; const sel = new Set(A.sel || []);
    for (const q of P.L) { const on = sel.has(q[0]), hv = q[0] === P.hover; if (!on && !hv) continue;
      const b = box(q), s = b.getSize(new V()), l = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(s.x + .04, s.y + .04, s.z + .04)), on ? lm : lh);
      b.getCenter(l.position); if (on && off) l.position.add(off); l.renderOrder = 10; l.userData.noAO = 1; g.add(l); }
    S.scene.add(g); S.dirty = true;
  };
  const ray = e => { const r = $('c').getBoundingClientRect(), rc = new THREE.Raycaster(); rc.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: -(e.clientY - r.top) / r.height * 2 + 1 }, S.cam); return rc.ray; };
  P.pick = e => { const R = ray(e); let best = null, bt = 1e9; for (const q of P.L) { const b = box(q); if (b.containsPoint(S.cam.position)) continue; const h = R.intersectBox(b, new V()); if (h) { const t = h.distanceTo(R.origin); if (t < bt) { bt = t; best = q; } } } return best; };
  let down = null;
  $('view').addEventListener('pointerdown', e => {
    if (e.button !== 0) return; if (A.mode === 'bld' && ln.sure(e)) { down = { x: e.clientX, y: e.clientY, put: 1 }; return; }   // a tool is chosen in the panel: a click places, a drag turns the camera
    if (!P.L.length) return; const q = P.pick(e); down = { x: e.clientX, y: e.clientY, q, drag: false };
    if (q && (A.sel || []).includes(q[0])) {                         // drag a selected module on the horizontal plane at its bottom
      const R = ray(e), y0 = (q[4] - q[7] / 2) / 100, t = (y0 - R.origin.y) / R.direction.y; if (!(t > 0)) return;
      down.drag = true; down.y0 = y0; down.p0 = R.at(t, new V()); down.alt = e.altKey; C.enabled = false; $('view').setPointerCapture(e.pointerId);
    }
  }, true);
  $('view').addEventListener('pointermove', e => {
    if (down && down.drag) { const R = ray(e), t = (down.y0 - R.origin.y) / R.direction.y; if (!(t > 0)) return; const d = R.at(t, new V()).sub(down.p0); d.y = 0; d.x = Math.round(d.x * 2) / 2; d.z = Math.round(d.z * 2) / 2; down.d = d; P.show(d); return; }
    if (ln.place) { $('c').style.cursor = 'crosshair'; if (P.hover) { P.hover = null; P.show(); } return; }
    if (e.buttons || !P.L.length) return; const q = P.pick(e), h = q ? q[0] : null; $('c').style.cursor = q && (A.sel || []).includes(h) ? 'move' : q ? 'pointer' : '';
    if (h !== P.hover) { P.hover = h; P.show(); }
  });
  $('view').addEventListener('pointerup', e => {
    if (!down) return; const d0 = down; down = null; C.enabled = true;
    if (d0.drag && d0.d && (d0.d.x || d0.d.z)) { const ids = new Set(A.sel || []), L = P.L.filter(q => ids.has(q[0])).map(q => ({ id: q[0], c: [q[2] + d0.d.x * 100, q[3] + d0.d.z * 100, q[4]], e: [q[5], q[6], q[7]], r: 0, cp: d0.alt || undefined }));
      pan().applyProxy(b64(L)); return; }
    if (Math.hypot(e.clientX - d0.x, e.clientY - d0.y) > 5) return;  // that was turning the camera
    if (d0.put) { ln.tap(e); return; }
    if (d0.q) { const ids = e.shiftKey || e.ctrlKey ? [...new Set([...(A.sel || []), d0.q[0]])] : [d0.q[0]]; A.sel = ids; P.show(); pan().selectIds(b64(ids)); }
  });
  addEventListener('keydown', e => {                                 // keys only when the mouse is over the 3D view (the panel has its own)
    if (e.key === 'Escape' && A.mode === 'bld' && $('view').matches(':hover')) { if (pan() && pan().esc) pan().esc(); return; }
    if (A.mode !== 'bld' || !A.sel || !A.sel.length || !$('view').matches(':hover') || e.ctrlKey || e.altKey) return;
    if (e.key === 'Delete') { pan().proxyDel(A.sel); e.preventDefault(); return; }
    const up = e.key === 'PageUp' || (e.shiftKey && e.key === 'ArrowUp'), dn = e.key === 'PageDown' || (e.shiftKey && e.key === 'ArrowDown');
    if (up || dn) { pan().nudge(A.sel, 0, 0, up ? 1 : -1, !e.repeat); e.preventDefault(); return; }
    const k = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]; if (!k) return;
    const f = new V(); S.cam.getWorldDirection(f); f.y = 0; f.normalize(); const r = new V(-f.z, 0, f.x), m = f.multiplyScalar(k[1]).add(r.multiplyScalar(k[0]));
    let X = 0, Z = 0; if (Math.abs(m.x) >= Math.abs(m.z)) X = Math.sign(m.x); else Z = Math.sign(m.z);  // nearest world axis (three x = UE X, z = UE Y)
    pan().nudge(A.sel, Z, -X, 0, !e.repeat); e.preventDefault();      // panel: x = UE Y, y = -UE X
  });
  return P;
})();
let key = '', last = 0, lastR = 0, dk = 1, tl = 0, av = 0, an = 0, adj = 0, drop = 0; S.texThrottle = 1;   // dk = share of the screen's own pixels while the camera moves: starts sharp, drops only when frames really take long (av = frame time ms)   // texture uploads (S.texDirty) redraw at most every 300 ms and once when the last one is in; nothing is drawn while S.hold (shaders compiling)
const loop = t => { requestAnimationFrame(loop); const w = $('view').clientWidth, h = $('view').clientHeight; C.update(); const mv = t - last < 180 || S.todo.length > 0, full = Math.min(2, Math.max(1, Math.sqrt(4e6 / (w * h)))), dpr = mv ? Math.max(.5, Math.min(devicePixelRatio || 1, full) * (A.dkFix || dk)) : full, k = [w, h, dpr.toFixed(3)].join(); if (k !== key && (S.dirty || !mv)) { key = k; S.size(w, h, dpr); an = 0; } S.pump(20); if (S.texDirty && (t - lastR >= 300 || (!S.wait && !S.todo.length))) S.dirty = true; if (S.dirty && !S.hold) { S.dirty = false; S.texDirty = false; lastR = t; S.render();
  // frame time while the user turns the camera: lower the pixel share in steps of 15 % when below ~38 fps, back up after 2 s above ~58 fps; at most one step per 0.6 s (a resize costs a frame)
  if (mv && tl && t - tl < 150 && !S.todo.length && t - last < 180) { const dt = t - tl;   // a longer gap = the camera stood still in between
    av = an++ ? av * .85 + dt * .15 : dt; A.av = av;
    if (an >= 8 && t - adj > 600) { if (av > 26 && dk > .52) { dk = Math.max(.52, dk * .85); adj = drop = t; an = 0; } else if (av < 17.5 && dk < 1 && t - drop > 2000) { dk = Math.min(1, dk / .85); adj = t; an = 0; } } }
  tl = t; if (A.thumbFor && !S.todo.length && !S.wait && !mv && A.mode === 'bld') thumb(); } };
const thumb = () => {                                                  // picture of the building for the list in Streets (the canvas right after render)
  const id = A.thumbFor; A.thumbFor = null; try { const c = document.createElement('canvas'), s = $('c'), k = Math.min(1, 240 / s.width); c.width = Math.round(s.width * k); c.height = Math.round(s.height * k);
    c.getContext('2d').drawImage(s, 0, 0, c.width, c.height); A.thumbs[id] = c.toDataURL('image/jpeg', .8); } catch (e) {} };
(async () => {
  S.aoScale = .5; [A.sty] = await Promise.all([fetch('out/styles.json').then(r => r.text()), Bg.load('out/zona.json'), S.init($('c'), { styles: STY, lights: 1, pitch: -36, yaw: 203, exp: 1.1, sun: 5.6, domeK: .47, hills: 1, tint: [.47, .42, .39], wild: 130, gnd: [.72, .58, .45], sky: [2.1, 1.55, 1.2] })]);
  S.cam.fov = 40; S.size($('view').clientWidth, $('view').clientHeight, 1); C = A.C = new THREE.OrbitControls(S.cam, $('c')); C.enableDamping = true; C.maxPolarAngle = 1.53; C.addEventListener('change', () => { last = performance.now(); S.dirty = true; ln.push(); });
  A.ready = true; A.px = px; A.fit = fit; A.ln = ln; A.helpers = ln.help; A.setView = ln.setView; A.viewMode = m => { ln.place = +m === 1; if (!ln.place) $('c').style.cursor = ''; }; $('p').src = 'panel.html?v=3461a153'; requestAnimationFrame(loop);
})();
}
