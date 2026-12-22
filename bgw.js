// bgw.js - the generator core (WebAssembly) in a Web Worker (21. 12. 2026): the page keeps drawing while a building is generated
// (Scrap tower 1.6 s, Classic block 0.7 s in the core). bg.js is the only one who talks to it; it sends the core files it fetched itself
// (bg_core.js URL with ?v=, bg_core.wasm, the style data, plc.json), so the hosting package (?v= on every file, --pak) needs nothing here.
// Messages {id, op, a} -> {id, r} or {id, err}. Ops: init, kit, convert, live (live also returns the models the core built, see Bg.mesh).
let M = null;
const td = new TextDecoder();
const wr = (k, v) => { M.FS.mkdirTree(k.slice(0, k.lastIndexOf('/'))); M.FS.writeFile(k, v); };
const call = (f, ...a) => {                                               // strings -> heap copies (freed after), numbers as they are; the core answers JSON text
  const own = [], p = a.map(s => { if (typeof s !== 'string') return s; const q = M.stringToNewUTF8(s); own.push(q); return q; });
  try { return JSON.parse(M.UTF8ToString(f(...p))); } finally { own.forEach(q => M._free(q)); } };
const mesh = name => {                                                   // made-to-measure model (roof, ivy, plates with holes ...): float arrays, UE cm
  const p = M.stringToNewUTF8(name); let h; try { h = JSON.parse(M.UTF8ToString(M._bg_mesh(p))); } finally { M._free(p); }
  if (h.err) return null; const nv = h.n.reduce((a, b) => a + b, 0) * 3, F = M.HEAPF32;
  return { name, slots: h.slots, n: h.n, P: F.slice(h.p / 4, h.p / 4 + nv * 3), N: F.slice(h.nr / 4, h.nr / 4 + nv * 3), U: F.slice(h.uv / 4, h.uv / 4 + nv * 2) };
};
const OPS = {
  init: async a => { importScripts(a.core);   // this core build has no wasmBinary option: the bytes the page fetched go in through instantiateWasm
    M = await BgCore({ instantiateWasm: (info, done) => { WebAssembly.instantiate(a.wasm, info).then(r => done(r.instance, r.module)); return {}; } }); const D = JSON.parse(td.decode(a.data)); for (const k in D) wr('/root/' + k, D[k]); return 1; },
  kit: a => {                                                            // inputs of the live preview + place planner, an empty file per kit model (the core checks they exist), slots
    const P = JSON.parse(td.decode(a.plc)); for (const k in P) wr('/root/' + k, P[k]);
    for (const d of ['/root/Generator/obj/mods', '/root/BuildGen/buildings', '/root/Content/BuildGen/Mods']) M.FS.mkdirTree(d);
    const dirs = new Set(); for (const p in a.sl) { const f = '/root/Content/' + p.slice(6) + '.uasset', d = f.slice(0, f.lastIndexOf('/')); if (!dirs.has(d)) { dirs.add(d); M.FS.mkdirTree(d); } M.FS.writeFile(f, ''); }
    wr('/root/web/slots.json', JSON.stringify(a.sl));
    const sm = {}, S0 = JSON.parse(P['Generator/slot_mats.json'] || '{}'); for (const k in S0) sm[k.toLowerCase()] = S0[k].split('.')[0];
    return sm;
  },
  convert: a => call(M._bg_convert, a.doc, 'web', 1),
  live: a => {
    const R = call(M._bg_live, a.doc, a.id);
    if (!R.err) { try { const pv = JSON.parse(M.FS.readFile('/root/Generator/mods.json', { encoding: 'utf8' })).bld.pv; R.pcs = pv.pcs || []; R.wear = pv.wear; } catch (e) { R.pcs = []; } }
    R.genM = (R.gen || []).map(mesh).filter(Boolean);                    // the models this call built; the page keeps them (Bg.mesh), the core keeps them too
    return R;
  },
};
onmessage = async e => {
  const { id, op, a } = e.data;
  try { const r = await OPS[op](a), tr = []; if (r && r.genM) for (const g of r.genM) tr.push(g.P.buffer, g.N.buffer, g.U.buffer); postMessage({ id, r }, tr); }
  catch (err) { postMessage({ id, err: '' + (err && err.stack || err) }); }
};
