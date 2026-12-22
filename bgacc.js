/* bgacc.js - check of a composer (BuildGen) building without a browser: access to surfaces (exact copy of access() from the panel
   assembler_ue.html), access to floors (places where the generator puts doors), collisions of stairs / platforms with modules, steep stairs.
   Works in Node (require) and in the browser (window.BGAcc). 13. 12. 2026.

   Coordinates: x right, y forward, z up; x,y,z = corner of the piece with the smallest coordinates; l along x, w along y, h along z (meters).
   Stairs: dir 0 climb toward +x, 1 toward +y, 2 toward -x, 3 toward -y; run length = l (dir 0/2) or w (dir 1/3); z = bottom, z + h = top.
   Platform: thickness PT = 0.3, top = z + 0.3.

   14. 12. 2026 (phase Core - shell, shell_rules.md):
   - triangles: a standing one (tri 'xmym'|'xpym'|'xpyp'|'xmyp') has its top = the inscribed rectangle at the right angle (half l x half w, C++ c1_topsurf),
     as an obstacle an exact triangular prism (insideSolid); a lying wedge 'zm' (bevel up) is not a surface, 'zp' (soffit) has a horizontal
     top = the whole rectangle; a lying wedge does not cover neighbors' walls (C++ insideAny skips it) and neither does a triangle / wedge cover a roof;
     collisions take the bounding box (conservative). Without triangles everything is exactly like access() of the panel.
   - merged clusters (C++ ConvMerge: full boxes with overlap > 2 cm in x, y, z + a standing triangle touching them): a member's floor
     is accessible when any member of the same cluster level has a door (members with a floor at that height connected by footprint overlap) -
     shell_rules.md 3.1, like the cppcheck.js oracle. Without overlapping boxes (all old buildings) nothing changes. */
(function (root, factory){
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BGAcc = factory();
})(typeof self !== 'undefined' ? self : this, function (){
  'use strict';
  const PT = 0.3, STEEP = 45;
  const FLOOR_H = 4.5;            // floor height in the randomizer / sample buildings
  const DOOR_WALL = 2.9;          // the generator puts a door only when >= 2.9 m of wall is above the floor
  const rectOf = p => [p.x, p.y, p.x + p.l, p.y + p.w];
  const hOf = p => p.t === 'plat' ? PT : p.h;
  const isPlainBox = p => p && p.t === 'box' && !p.form && !p.tri && !p.turn;
  const TRI_V = ['xmym', 'xpym', 'xpyp', 'xmyp'];
  const isTriV = p => !!p && p.t === 'box' && !p.form && !p.turn && TRI_V.includes(p.tri);
  const isLie = p => !!p && p.t === 'box' && !p.form && !p.turn && typeof p.tri === 'string' && /^(xm|xp|ym|yp)(zm|zp)$/.test(p.tri);
  /* standing triangle: [C (right angle), A, B] */
  function triPoly(p){
    const x0 = p.x, y0 = p.y, x1 = p.x + p.l, y1 = p.y + p.w;
    const C = {xmym: [x0, y0], xpym: [x1, y0], xpyp: [x1, y1], xmyp: [x0, y1]}[p.tri];
    return [C, [C[0] === x0 ? x1 : x0, C[1]], [C[0], C[1] === y0 ? y1 : y0]];
  }
  /* point (x, y) inside the triangle at least e from the hypotenuse (legs = rectangle edges, handled by the caller) */
  function inTriXY(x, y, p, e){
    const [C, A, B] = triPoly(p);
    const s = (A[0] - B[0]) * (y - B[1]) - (A[1] - B[1]) * (x - B[0]);
    const sc = (A[0] - B[0]) * (C[1] - B[1]) - (A[1] - B[1]) * (C[0] - B[0]);
    return s * Math.sign(sc) > (e || 0) * Math.hypot(A[0] - B[0], A[1] - B[1]);
  }
  /* top of a standing triangle = inscribed rectangle at the right angle (C++ c1_topsurf) */
  function triTopRect(p){
    const t = p.tri, hl = p.l / 2, hw = p.w / 2;
    const xr = t[1] === 'm' ? [p.x, p.x + hl] : [p.x + p.l - hl, p.x + p.l];
    const yr = t[3] === 'm' ? [p.y, p.y + hw] : [p.y + p.w - hw, p.y + p.w];
    return [xr[0], yr[0], xr[1], yr[1]];
  }

  function topSurf(p){
    switch (p.t){
      case 'box': case 'hall':
        if (p.form) return null;
        if (isTriV(p)) return {z: p.z + p.h, r: triTopRect(p)};
        if (isLie(p)) return p.tri.endsWith('zp') ? {z: p.z + p.h, r: rectOf(p)} : null;   // a bevel up has no surface
        return {z: p.z + p.h, r: rectOf(p)};
      case 'plat': return {z: p.z + PT, r: rectOf(p)};
      default: return null;
    }
  }
  function overlap(a, b){ return [Math.min(a[2], b[2]) - Math.max(a[0], b[0]), Math.min(a[3], b[3]) - Math.max(a[1], b[1])]; }
  function stairEnds(p){
    const [x1, y1, x2, y2] = rectOf(p), s = 0.5, run = p.dir % 2 === 0 ? p.l : p.w;
    let b, t;
    if (p.dir === 0){ b = [x1 - s, y1, x1, y2]; t = [x2, y1, x2 + s, y2]; }
    else if (p.dir === 2){ b = [x2, y1, x2 + s, y2]; t = [x1 - s, y1, x1, y2]; }
    else if (p.dir === 1){ b = [x1, y1 - s, x2, y1]; t = [x1, y2, x2, y2 + s]; }
    else { b = [x1, y2, x2, y2 + s]; t = [x1, y1 - s, x2, y1]; }
    return {b, t, ang: Math.atan2(p.h, run) * 180 / Math.PI};
  }
  function linked(a, b){
    if (Math.abs(a.z - b.z) > 0.45) return false;
    const [ox, oy] = overlap(a.r, b.r);
    if (ox > 0.05 && oy > 0.05 && Math.max(ox, oy) >= 0.6) return true;
    if (ox > -0.15 && ox <= 0.05 && oy >= 0.6) return true;
    if (oy > -0.15 && oy <= 0.05 && ox >= 0.6) return true;
    return false;
  }
  /* exactly like access() in the panel: nodes = ground, stair ends, uncovered tops; BFS from the ground */
  function access(pieces){
    const nodes = [{z: 0, r: [-1e4, -1e4, 1e4, 1e4], kind: 'ground'}], extra = [], status = {};
    let steep = 0;
    for (const p of pieces){
      if (p.t === 'stair'){
        const e = stairEnds(p), i = nodes.length;
        nodes.push({z: p.z, r: e.b, pid: p.id, kind: 'sb'}, {z: p.z + p.h, r: e.t, pid: p.id, kind: 'st'});
        if (e.ang <= STEEP) extra.push([i, i + 1]); else steep++;
        continue;
      }
      const s = topSurf(p); if (!s) continue;
      const covered = pieces.some(q => q.id !== p.id && q.t !== 'stair' && !q.tri && Math.abs(q.z - s.z) < 0.05 &&
        q.x <= s.r[0] + 0.01 && q.y <= s.r[1] + 0.01 && q.x + q.l >= s.r[2] - 0.01 && q.y + q.w >= s.r[3] - 0.01);
      if (!covered) nodes.push({z: s.z, r: s.r, pid: p.id, kind: 'top'});
    }
    const adj = nodes.map(() => []);
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++)
      if (linked(nodes[i], nodes[j])){ adj[i].push(j); adj[j].push(i); }
    for (const [a, b] of extra){ adj[a].push(b); adj[b].push(a); }
    const seen = new Set([0]), q = [0];
    while (q.length){ const i = q.shift(); for (const j of adj[i]) if (!seen.has(j)){ seen.add(j); q.push(j); } }
    let tot = 0, ok = 0;
    const byId = id => pieces.find(p => p.id === id);
    nodes.forEach((n, i) => {
      if (n.kind === 'top'){ tot++; if (seen.has(i)) ok++; status[n.pid] = seen.has(i) ? 'ok' : 'no'; }
      if (n.kind === 'sb') status[n.pid] = seen.has(i) && stairEnds(byId(n.pid)).ang <= STEEP ? 'ok' : 'no';
    });
    return {nodes, seen, status, tot, ok, steep};
  }

  /* is point (x, y, z) inside a solid module (not on its surface)? */
  function insideSolid(x, y, z, pieces, skip){
    for (const q of pieces){
      if (q === skip || q.t !== 'box' || q.form || isLie(q)) continue;       // a lying wedge does not cover a neighbor's wall (like C++ / cppcheck)
      if (x > q.x + 0.02 && x < q.x + q.l - 0.02 && y > q.y + 0.02 && y < q.y + q.w - 0.02 && z > q.z + 0.02 && z < q.z + q.h - 0.02){
        if (q.tri && isTriV(q) && !inTriXY(x, y, q, 0.02)) continue;
        /* 14. 12. (final check): in the bevel zone the box is narrowed (like cppcheck insideAny) - a neighbor's wall below the bottom / above the top
           bevel is not covered (the wall of a slab in a pocket under the slanted soffit of the crown = a level that needs a door) */
        let ins = 0, bm = null;
        if (q.bev && +q.bev.h > 0 && z > q.z + q.h - q.bev.h){ ins = (z - (q.z + q.h - q.bev.h)) / q.bev.h * (+q.bev.d || 0); bm = q.bev.m; }
        else if (q.bevB && +q.bevB.h > 0 && z < q.z + q.bevB.h){ ins = (q.z + q.bevB.h - z) / q.bevB.h * (+q.bevB.d || 0); bm = q.bevB.m; }
        if (ins > 0){
          if (bm !== 'x' && !(x > q.x + ins + 0.02 && x < q.x + q.l - ins - 0.02)) continue;
          if (bm !== 'y' && !(y > q.y + ins + 0.02 && y < q.y + q.w - ins - 0.02)) continue;
        }
        return true;
      }
    }
    return false;
  }

  /* ---------- merged clusters (C++ ConvMerge merge_prep) ---------- */
  const ov1 = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);
  function clipPoly(T, nx, ny, d){
    const out = [];
    for (let i = 0; i < T.length; i++){
      const a = T[i], b = T[(i + 1) % T.length];
      const da = nx * a[0] + ny * a[1] - d, db = nx * b[0] + ny * b[1] - d;
      if (da <= 0) out.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)){ const t = da / (da - db); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
    }
    return out;
  }
  /* footprint of triangle t and rectangle r (enlarged by e) overlap / touch */
  function triRectXY(t, r, e){
    let T = triPoly(t);
    T = clipPoly(T, -1, 0, -(r.x - e)); T = clipPoly(T, 1, 0, r.x + r.l + e);
    T = clipPoly(T, 0, -1, -(r.y - e)); T = clipPoly(T, 0, 1, r.y + r.w + e);
    if (T.length < 3) return false;
    let a = 0; for (let i = 0; i < T.length; i++){ const p = T[i], q = T[(i + 1) % T.length]; a += p[0] * q[1] - q[0] * p[1]; }
    return Math.abs(a) > 2e-5;
  }
  const isMergeSolid = p => isPlainBox(p) || (p && p.t === 'hall' && !p.form);
  /* clusters: Map id -> cluster index (only full boxes / halls and standing triangles) */
  function clusters(pieces){
    const C = pieces.filter(p => isMergeSolid(p) || isTriV(p)), par = C.map((_, i) => i);
    const f = i => par[i] === i ? i : (par[i] = f(par[i]));
    for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++){
      const a = C[i], b = C[j], ta = isTriV(a), tb = isTriV(b);
      if (ta && tb) continue;
      if (ov1(a.z, a.z + a.h, b.z, b.z + b.h) <= 0.02) continue;
      let m;
      if (!ta && !tb) m = ov1(a.x, a.x + a.l, b.x, b.x + b.l) > 0.02 && ov1(a.y, a.y + a.w, b.y, b.y + b.w) > 0.02;
      else m = ta ? triRectXY(a, b, 0.02) : triRectXY(b, a, 0.02);
      if (m) par[f(i)] = f(j);
    }
    const out = new Map(), idx = new Map();
    C.forEach((p, i) => { const r = f(i); if (!idx.has(r)) idx.set(r, idx.size); out.set(p.id, idx.get(r)); });
    return out;
  }
  /* cluster levels for the floor list fl ([{pid, z}]): returns an array - the level component index for each floor (same number =
     one interior of the merged mass at that height). Members: full boxes with a floor at z (also hidden) + a standing triangle that has a
     high enough wall at z; connected by footprint overlap > 2 cm (a triangle by touch). */
  function levelComps(pieces, fl, cl){
    cl = cl || clusters(pieces);
    const byId = new Map(pieces.map(p => [p.id, p])), comp = new Array(fl.length).fill(-1);
    const groups = new Map();                       // 'cl|z' -> [indexy fl]
    fl.forEach((f, i) => { const c = cl.get(f.pid); if (c == null) return; const k = c + '|' + Math.round(f.z * 20); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); });
    let next = 0;
    const tris = pieces.filter(isTriV);
    for (const [k, idxs] of groups){
      const c = +k.split('|')[0], z = fl[idxs[0]].z;
      if (idxs.length === 1 && !tris.some(t => cl.get(t.id) === c)){ comp[idxs[0]] = next++; continue; }
      const mem = idxs.map(i => ({i, p: byId.get(fl[i].pid)}));
      for (const t of tris) if (cl.get(t.id) === c && t.z <= z + 0.05 && z + DOOR_WALL <= t.z + t.h + 1e-6) mem.push({i: -1, p: t});
      const par = mem.map((_, i) => i), f = i => par[i] === i ? i : (par[i] = f(par[i]));
      for (let a = 0; a < mem.length; a++) for (let b = a + 1; b < mem.length; b++){
        const p = mem[a].p, q = mem[b].p, tp = isTriV(p), tq = isTriV(q);
        if (tp && tq) continue;
        const o = !tp && !tq ? ov1(p.x, p.x + p.l, q.x, q.x + q.l) > 0.02 && ov1(p.y, p.y + p.w, q.y, q.y + q.w) > 0.02 : tp ? triRectXY(p, q, 0.02) : triRectXY(q, p, 0.02);
        if (o) par[f(a)] = f(b);
      }
      const base = new Map();
      mem.forEach((m, a) => { if (m.i < 0) return; const r = f(a); if (!base.has(r)) base.set(r, next++); comp[m.i] = base.get(r); });
    }
    return comp;
  }

  /* Floor access: for each full box (box without tri / turn / form) and each level z_k = z + k*FLOOR_H (k >= 0) above which >= DOOR_WALL of wall remains,
     looks for an accessible floor (ground, platform top, roof of another module, upper / lower end of stairs) at height z_k +- 0.45
     that at one of its walls satisfies the C++ door conditions (starts <= 0.3 m from the wall, reaches >= 1.2 m out, >= 1.6 m along the wall without corners) and a bit in front of the wall is not inside another module.
     A level whose wall is covered at that spot by an adjacent module (interior of a merged mass) does not count as an error if it is covered entirely
     (all 4 walls at that height inside other modules). Returns a list {pid, z, ok}. */
  function floorAccess(pieces, acc){
    acc = acc || access(pieces);
    const reach = acc.nodes.filter((n, i) => acc.seen.has(i));
    const out = [];
    for (const p of pieces){
      if (!isPlainBox(p)) continue;
      const bevB = p.bevB ? p.bevB.h : 0, bevT = p.bev ? p.bev.h : 0;
      for (let k = 0; ; k++){
        const z = p.z + k * FLOOR_H;
        if (z + DOOR_WALL > p.z + p.h - bevT + 1e-6) break;
        if (z < p.z + bevB - 1e-6) continue;            // under the bottom bevel the wall is not vertical
        const walls = [
          {f: 'xm', seg: [p.y, p.y + p.w], at: p.x, ax: 'x', out: -1},
          {f: 'xp', seg: [p.y, p.y + p.w], at: p.x + p.l, ax: 'x', out: 1},
          {f: 'ym', seg: [p.x, p.x + p.l], at: p.y, ax: 'y', out: -1},
          {f: 'yp', seg: [p.x, p.x + p.l], at: p.y + p.w, ax: 'y', out: 1}];
        let ok = false, anyFree = false;
        for (const W of walls){
          // is the wall at this height free at least somewhere (not inside an adjacent module)?
          let freeHere = false;
          for (let s = W.seg[0] + 0.5; s < W.seg[1] - 0.4; s += 1){
            const px = W.ax === 'x' ? W.at + W.out * 0.3 : s, py = W.ax === 'x' ? s : W.at + W.out * 0.3;
            if (!insideSolid(px, py, z + 1.5, pieces, p)){ freeHere = true; break; }
          }
          if (!freeHere) continue;
          anyFree = true;
          const rr = p.edge === 'sharp' ? 0 : (Math.min(p.l, p.w) >= 16 ? 1.2 : Math.min(p.l, p.w) >= 8 ? 0.8 : 0.4), m = rr + 0.5;
          for (const n of reach){
            if (Math.abs(n.z - z) > 0.3) continue;
            const r = n.r;
            let reachD, near, along;
            if (W.ax === 'x'){
              reachD = W.out > 0 ? r[2] - W.at : W.at - r[0];
              near = W.out > 0 ? r[0] - W.at : W.at - r[2];
              along = Math.min(r[3], W.seg[1] - m) - Math.max(r[1], W.seg[0] + m);
            } else {
              reachD = W.out > 0 ? r[3] - W.at : W.at - r[1];
              near = W.out > 0 ? r[1] - W.at : W.at - r[3];
              along = Math.min(r[2], W.seg[1] - m) - Math.max(r[0], W.seg[0] + m);
            }
            /* like C++ Conv_BoxDet updoors: reach >= 1.2, near <= 0.3, e1 - e0 >= 1.6 (verge m = corner radius + 0.5) */
            if (reachD < 1.2 || near > 0.3 || along < 1.6) continue;
            ok = true; break;
          }
          if (ok) break;
        }
        out.push({pid: p.id, z, ok: ok || !anyFree, hidden: !anyFree, own: ok});
      }
    }
    /* cluster rule: a level of the merged mass is satisfied by the door of one member */
    const comp = levelComps(pieces, out), good = new Set();
    out.forEach((f, i) => { if (f.own && comp[i] >= 0) good.add(comp[i]); });
    out.forEach((f, i) => { if (!f.ok && comp[i] >= 0 && good.has(comp[i])){ f.ok = true; f.viaCluster = true; } });
    return out;
  }

  /* collisions: stairs and platforms must not enter solid modules, stairs must not have an obstacle above them within 2.1 m (headroom) */
  function collisions(pieces){
    const bad = [];
    const solid = pieces.filter(q => q.t === 'box' && !q.form);
    const ovl = (a, b, e) => a[0] < b[3] - e && a[3] > b[0] + e && a[1] < b[4] - e && a[4] > b[1] + e && a[2] < b[5] - e && a[5] > b[2] + e;
    const aabb = q => [q.x, q.y, q.z, q.x + q.l, q.y + q.w, q.z + hOf(q)];
    for (const p of pieces){
      if (p.t !== 'stair' && p.t !== 'plat') continue;
      const A = aabb(p);
      for (const q of solid) if (ovl(A, aabb(q), 0.05)) bad.push({pid: p.id, with: q.id, kind: 'solid'});
      if (p.t === 'stair'){
        const H = [p.x + 0.05, p.y + 0.05, p.z + 0.2, p.x + p.l - 0.05, p.y + p.w - 0.05, p.z + p.h + 2.1];
        for (const q of pieces){
          if (q === p || q.t === 'stair' && false) continue;
          if (q.t !== 'box' && q.t !== 'plat' && q.t !== 'stair') continue;
          const B = aabb(q);
          if (q.t === 'stair'){ if (ovl(aabb(p), B, 0.05)) bad.push({pid: p.id, with: q.id, kind: 'stair-stair'}); continue; }
          if (ovl(H, B, 0.05)){
            // exception: the landing / roof the stairs exit onto (top ~ z + h) or descend from (top ~ z)
            const top = B[5];
            if (Math.abs(top - (p.z + p.h)) <= 0.45 || Math.abs(top - p.z) <= 0.45) continue;
            bad.push({pid: p.id, with: q.id, kind: 'headroom'});
          }
        }
      }
    }
    // each pair reported once
    const seen = new Set();
    return bad.filter(b => { const k = [b.pid, b.with].sort().join('|') + b.kind; if (seen.has(k)) return false; seen.add(k); return true; });
  }

  /* overall report; doc = {pieces} or an array of pieces */
  function report(doc, W, D, H){
    const pieces = Array.isArray(doc) ? doc : doc.pieces;
    const acc = access(pieces), fl = floorAccess(pieces, acc), col = collisions(pieces);
    let bx = [1e9, 1e9, 0, -1e9, -1e9, -1e9];
    for (const p of pieces){ bx[0] = Math.min(bx[0], p.x); bx[1] = Math.min(bx[1], p.y); bx[3] = Math.max(bx[3], p.x + p.l); bx[4] = Math.max(bx[4], p.y + p.w); bx[5] = Math.max(bx[5], p.z + hOf(p)); }
    const flBad = fl.filter(f => !f.ok);
    const r = {
      pieces: pieces.length,
      tops: acc.tot, topsOk: acc.ok, steep: acc.steep,
      floors: fl.length, floorsOk: fl.length - flBad.length, floorsBad: flBad,
      collisions: col,
      bbox: {x0: bx[0], y0: bx[1], x1: bx[3], y1: bx[4], h: bx[5]},
      unreached: Object.keys(acc.status).filter(k => acc.status[k] === 'no')
    };
    if (W != null) r.inBounds = bx[0] >= -1e-6 && bx[1] >= -1e-6 && bx[3] - bx[0] <= W + 1e-6 && bx[4] - bx[1] <= D + 1e-6 && bx[5] <= H + 1e-6;
    r.ok = r.tops === r.topsOk && r.steep === 0 && flBad.length === 0 && col.length === 0 && (r.inBounds !== false);
    return r;
  }
  return {PT, STEEP, FLOOR_H, DOOR_WALL, rectOf, hOf, topSurf, stairEnds, linked, access, floorAccess, collisions, report,
    isTriV, isLie, triPoly, inTriXY, triTopRect, triRectXY, clusters, levelComps, insideSolid};
});
