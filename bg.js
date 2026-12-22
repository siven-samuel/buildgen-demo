// bg.js - the generator core (WebAssembly) and its data; Bg.convert(doc) -> Promise {mods, bld} (= conv_test.exe --kit 1 "out")
// 18. 12. 2026: kit styles (Classic / Navy / Military / Scrap): Bg.kit() loads out/plc.json (inputs of the live preview + place planner),
// out/kit/kit.json (models the page has) and out/kit/mats.json; Bg.live(doc, id) -> Promise {live, plan, mats, gen, pcs} = editor live preview;
// Bg.mesh(name) = a made-to-measure model built by the core (roof, ivy, plates with holes ...) as float arrays (UE cm), synchronous.
// 21. 12. 2026: the core runs in a Web Worker (bgw.js), so convert / live answer with a Promise and the 3D view keeps moving meanwhile.
// The files are fetched here (the hosting package adds ?v= / reads --pak through the page's fetch) and handed over to the worker.
// The models of each live call come back with it and stay in Bg.gen; Bg.mesh only reads them.
window.Bg = { load: async (data = 'out/western.json', dir = 'out/') => {
  const buf = u => fetch(u).then(r => { if (!r.ok) throw Error('missing ' + u); return r.arrayBuffer(); }), json = u => buf(u).then(b => JSON.parse(new TextDecoder().decode(b)));
  const el = document.querySelector('script[src*="bg_core.js"]'), core = el ? el.src : new URL(dir + 'bg_core.js', location.href).href;
  const w = Bg.W = new Worker('bgw.js' + (window.BG_V ? '?v=' + window.BG_V : '')), P = new Map(); let n = 0;
  w.onmessage = e => { const p = P.get(e.data.id); if (!p) return; P.delete(e.data.id); if (e.data.err) p[1](Error(e.data.err)); else p[0](e.data.r); };
  w.onerror = e => { const er = Error('core worker: ' + (e.message || 'failed to start')); P.forEach(p => p[1](er)); P.clear(); };
  const call = (op, a, tr) => new Promise((res, rej) => { const id = ++n; P.set(id, [res, rej]); w.postMessage({ id, op, a }, tr || []); });   // the worker answers in order
  const [wasm, D] = await Promise.all([buf(dir + 'bg_core.wasm'), buf(data)]);
  await call('init', { core, wasm, data: D }, [wasm, D]);
  Bg.gen = new Map();
  Bg.convert = doc => call('convert', { doc: JSON.stringify(doc) });
  Bg.kit = () => Bg._kit || (Bg._kit = (async () => {
    const [Pl, K, T] = await Promise.all([buf(dir + 'plc.json'), json(dir + 'kit/kit.json'), json(dir + 'kit/mats.json')]);
    const sl = {}; for (const p in K) sl[p] = K[p][1];
    Bg.slotMat = await call('kit', { plc: Pl, sl }, [Pl]); Bg.K = K; Bg.T = T;   // Bg.K last: callers test it for "kit loaded"
  })());
  Bg.live = async (doc, id) => { const R = await call('live', { doc: JSON.stringify(doc), id: id || 'web' }); for (const g of R.genM || []) Bg.gen.set(g.name, g); delete R.genM; return R; };
  Bg.mesh = name => Bg.gen.get(name) || null;
} };
