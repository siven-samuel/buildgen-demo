// ue_web.js - stands in for the Unreal bridge (window.ue.bridge) when the plugin panel runs on the web page; talks to app.js / street.js in the parent window (docs/web.md)
{
const host = () => parent.BgApp, st = () => parent.BgApp.st, ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }, ret = v => Promise.resolve(typeof v === 'string' ? v : JSON.stringify(v)), docs = {};
localStorage.setItem('skladacka-lang', 'en');
window.__bgWeb = 1;                                                        // panel: "Saved on this device"
window.ue = { bridge: {
  log: t => (window.ueLogs = window.ueLogs || []).push(String(t)), setlang: () => {}, viewmode: m => { const h = host(); if (h.viewMode) h.viewMode(m); }, helpers: j => { const h = host(); if (h.helpers) h.helpers(j); }, setview: j => { const h = host(); if (h.setView) h.setView(j); },
  editmode: on => host().setMode(on ? 'bld' : 'street'),
  loadall: async () => { Object.assign(docs, await host().docs()); return JSON.stringify({ buildings: docs }); },
  savedoc: (id, j) => { docs[id] = JSON.parse(j); host().save(id, docs[id]); return ret('1'); }, deletedoc: id => { delete docs[id]; host().save(id, null); return ret('1'); }, savelib: () => ret('1'),
  liveupdate: id => { host().live(id, docs[id]); return ret('{}'); }, liststyles: () => host().styles(), acccounts: id => ret(host().dop(id)),
  selectpieces: j => { host().select(JSON.parse(j || '[]')); return ret('1'); },
  // Streets tab (street.js = BuildGenStreet.cpp of the plugin)
  streetlist: () => st().list(), streetplace: id => st().place(id), streetplaceray: j => st().placeRay(j), streetplacecmd: c => st().placeCmd(c),
  streetselect: (j, add) => st().select(j, add), streetmove: j => st().move(j), streetdelete: () => st().del(), streetmirror: () => st().mirror(),
  streetrotate: d => st().rotate(d), streetground: () => st().ground(), streetdraw: v => st().draw(v), streetroadset: j => st().roadSet(j),
  streetsave: id => st().save(id), streetfill: j => st().fill(j), streetfloor: v => st().floor(v), streetfloorroad: v => st().floorRoad(v), streetauto: v => st().auto(v),
  thumb: id => st().thumb(id),
  editbegin: (cp, id, src, name) => { const c = st().state().cp.find(x => x.n === cp); if (src) st().retarget(cp, id); setTimeout(() => window.__bg.editOpen(id, name || (c ? c.l : id)), 0); return ret({ ok: 1 }); }, editdone: () => ret('1')
} };
for (const n of ['pointerdown', 'wheel', 'keydown']) addEventListener(n, () => { const h = host(); if (h.ln) h.ln.own = 'panel'; }, { capture: true, passive: true });   // cameras: the touched side leads (app.js ln)
addEventListener('error', e => (window.ueErr = window.ueErr || []).push(e.message)); addEventListener('unhandledrejection', e => (window.ueErr = window.ueErr || []).push('' + (e.reason && e.reason.stack || e.reason)));
// web only: "Auto road" in Streets (new 18. 12. 2026, the plugin gets it later), no blocks / city lights (those are the Unreal map)
addEventListener('DOMContentLoaded', () => {
  const pv = document.getElementById('paneV'); if (!pv) return;
  const css = document.createElement('style'); css.textContent = '#stWebHide,.txt.add{display:none!important}'; document.head.appendChild(css);   // .txt.add = '+ import texture' tile (needs the editor)
  const lab = document.createElement('label'); lab.className = 'chk'; lab.id = 'stAuto'; lab.style.cssText = 'display:flex;gap:8px;align-items:center;margin:8px 0 2px';
  lab.innerHTML = '<input type="checkbox"> <span><b>Auto road</b> – a road appears by itself in front of the buildings (two rows facing each other share one)</span>';
  const cb = lab.querySelector('input'); cb.checked = !!(parent.BgApp.st && parent.BgApp.st.state().auto); cb.addEventListener('change', () => window.ue.bridge.streetauto(cb.checked ? 1 : 0));
  const d = document.getElementById('stDraw'); d.parentNode.insertBefore(lab, d);
  for (const b of pv.querySelectorAll('#stSub [data-v=k],#stSub [data-v=s],#stSub [data-v=g]')) b.hidden = true;
  const ol = pv.querySelector('#stEmpty ol'); while (ol && ol.children[2]) ol.children[2].remove();
  setInterval(() => { const s = parent.BgApp.st; if (s && document.activeElement !== cb) cb.checked = !!s.state().auto; }, 1000);
});
}
