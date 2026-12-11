/* Drone Show Portrait - plain JavaScript, everything drawn on one <canvas>.
   No libraries, no network. The photo never leaves this computer. */
(function () {
'use strict';

// ---------- small helpers ----------
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const sstep = x => { x = clamp(x, 0, 1); return x * x * x * (x * (6 * x - 15) + 10); }; // smootherstep
const sm3 = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }; // smoothstep
const pct = (arr, p) => { if (!arr.length) return 0; const s = Float32Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const LOOP = 27;                       // seconds in one show loop
const $ = id => document.getElementById(id);

const cv = $('c'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1, horizon = 0;   // screen size, pixel ratio, skyline base line
let skyCv = null;                         // pre-rendered skyline
let model = null;                         // result of reading the photo
let drones = [], sp = 8, dotR = 1.4;      // the drones and their spacing / dot radius
let L = {};                               // layout numbers (portrait box, globe centre...)
let fxLive = null;                        // live fireworks
let tStart = performance.now();           // show clock start

// ---------- name / photo settings ----------
const qs = new URLSearchParams(location.search);
const FREEZE = qs.has('t') ? parseFloat(qs.get('t')) : null;   // ?t=10 holds the show at that second (handy for screenshots)
let nameStr = qs.has('name') ? qs.get('name') : (localStorage.getItem('ds-name') !== null ? localStorage.getItem('ds-name') : 'Deepansh Chand');
nameStr = (nameStr || '').toUpperCase().slice(0, 24);

// ---------- the single-stroke drone font (glyphs live in a 4x6 box, y down) ----------
const O_ = [[1,0],[3,0],[4,1],[4,5],[3,6],[1,6],[0,5],[0,1],[1,0]];
const P_ = [[0,6],[0,0],[3,0],[4,1],[4,2],[3,3],[0,3]];
const FONT = {
  A:[[[0,6],[2,0],[4,6]],[[.7,4],[3.3,4]]],
  B:[[[0,6],[0,0],[3,0],[4,1],[4,2],[3,3],[0,3]],[[3,3],[4,4],[4,5],[3,6],[0,6]]],
  C:[[[4,1],[3,0],[1,0],[0,1],[0,5],[1,6],[3,6],[4,5]]],
  D:[[[0,0],[0,6],[2.5,6],[4,4.5],[4,1.5],[2.5,0],[0,0]]],
  E:[[[4,0],[0,0],[0,6],[4,6]],[[0,3],[3,3]]],
  F:[[[4,0],[0,0],[0,6]],[[0,3],[3,3]]],
  G:[[[4,1],[3,0],[1,0],[0,1],[0,5],[1,6],[3,6],[4,5],[4,3.5],[2.5,3.5]]],
  H:[[[0,0],[0,6]],[[4,0],[4,6]],[[0,3],[4,3]]],
  I:[[[1,0],[3,0]],[[2,0],[2,6]],[[1,6],[3,6]]],
  J:[[[4,0],[4,5],[3,6],[1,6],[0,5]]],
  K:[[[0,0],[0,6]],[[4,0],[0,3.5]],[[1.3,2.6],[4,6]]],
  L:[[[0,0],[0,6],[4,6]]],
  M:[[[0,6],[0,0],[2,3],[4,0],[4,6]]],
  N:[[[0,6],[0,0],[4,6],[4,0]]],
  O:[O_], P:[P_], Q:[O_,[[2.5,4.5],[4,6]]], R:[P_,[[2,3],[4,6]]],
  S:[[[4,1],[3,0],[1,0],[0,1],[0,2],[1,3],[3,3],[4,4],[4,5],[3,6],[1,6],[0,5]]],
  T:[[[0,0],[4,0]],[[2,0],[2,6]]],
  U:[[[0,0],[0,5],[1,6],[3,6],[4,5],[4,0]]],
  V:[[[0,0],[2,6],[4,0]]],
  W:[[[0,0],[1,6],[2,3],[3,6],[4,0]]],
  X:[[[0,0],[4,6]],[[4,0],[0,6]]],
  Y:[[[0,0],[2,3],[4,0]],[[2,3],[2,6]]],
  Z:[[[0,0],[4,0],[0,6],[4,6]]],
  '0':[O_],
  '1':[[[1,1],[2,0],[2,6]],[[1,6],[3,6]]],
  '2':[[[0,1],[1,0],[3,0],[4,1],[4,2],[0,6],[4,6]]],
  '3':[[[0,1],[1,0],[3,0],[4,1],[4,2],[3,3],[1.5,3]],[[3,3],[4,4],[4,5],[3,6],[1,6],[0,5]]],
  '4':[[[3,6],[3,0],[0,4],[4,4]]],
  '5':[[[4,0],[0,0],[0,3],[3,3],[4,4],[4,5],[3,6],[0,6]]],
  '6':[[[4,.5],[3,0],[1,0],[0,1],[0,5],[1,6],[3,6],[4,5],[4,4],[3,3],[0,3]]],
  '7':[[[0,0],[4,0],[1.5,6]]],
  '8':[[[1,3],[0,2],[0,1],[1,0],[3,0],[4,1],[4,2],[3,3],[1,3],[0,4],[0,5],[1,6],[3,6],[4,5],[4,4],[3,3]]],
  '9':[[[4,3],[1,3],[0,2],[0,1],[1,0],[3,0],[4,1],[4,5],[3,6],[1,6]]],
  '-':[[[1,3],[3,3]]], '!':[[[2,0],[2,4.2]],[[2,6],[2,6]]], '.':[[[2,6],[2,6]]],
  '\u2665':[[[2,6],[0,3],[0,1],[1,0],[2,1],[3,0],[4,1],[4,3],[2,6]]]
};

// ======================================================================
// PERFORMANCE BUDGET + ENGINE CLIENT
//   Everything heavy (decode, analysis, matte, drone sampling, photographic layer) runs in a Web Worker so the show
//   keeps animating at full frame rate while a photo is processed. If workers / OffscreenCanvas / createImageBitmap
//   are missing the very same engine code runs on the main thread in short time slices instead.
// ======================================================================
const PERF = (() => {
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  const small = Math.min(screen.width, screen.height) < 700 || (window.matchMedia && matchMedia('(pointer:coarse)').matches);
  const big = !small && cores >= 8 && mem >= 8;
  return {
    maxDrones: small ? 30000 : big ? 64000 : cores >= 4 ? 48000 : 32000,
    hiPx: small ? 4.5e6 : big ? 12e6 : 8e6,        // max pixels of the full-resolution photo layer (RGBA bytes: 4 per pixel)
    cachePx: small ? 5e6 : big ? 14e6 : 9e6        // max device pixels of the finished portrait layer
  };
})();
const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const perfNow = () => ({ hiPx: PERF.hiPx, scrW: screen.width, scrH: screen.height, dpr: window.devicePixelRatio || 1 });
// width of the full-resolution photo layer: min(photo, 2 x what the screen can show, memory budget); never upscaled
function hiTarget(srcW, aspect, perf) {
  const need = Math.ceil(Math.min(perf.scrW * 0.95, perf.scrH * 0.85 / aspect) * Math.min(perf.dpr, 3) * 2);
  return Math.min(srcW, Math.max(1600, need), Math.floor(Math.sqrt(perf.hiPx / aspect)));
}

// main-thread driver for generators (fallback path): slices of `budget` ms, a message-channel hop between slices
const sliceCh = new MessageChannel(), sliceQ = [];
sliceCh.port1.onmessage = () => { const f = sliceQ.shift(); if (f) f(); };
const nextSlice = f => { sliceQ.push(f); sliceCh.port2.postMessage(0); };
function drive(gen, budget, ctl) {
  return new Promise((resolve, reject) => {
    (function step() {
      if (ctl && ctl.stop) return resolve(undefined);
      const t0 = performance.now();
      try { let r; do { r = gen.next(); if (r.done) return resolve(r.value); } while (performance.now() - t0 < budget); } catch (e) { return reject(e); }
      nextSlice(step);
    })();
  });
}
const freeImg = x => { if (!x) return; if (x.close) x.close(); else x.width = x.height = 0; };   // ImageBitmap or canvas: give the memory back now

// glue that runs inside the Worker (the ENGINE source is prepended)
const WORKER_GLUE = `
const sess = E.session(), cur = { load: 0, samples: 0, cache: 0 };
async function run(gen, kind, token) {
  let last = performance.now();
  for (;;) {
    const r = gen.next(); if (r.done) return r.value;
    if (performance.now() - last > 30) { await new Promise(r => setTimeout(r, 0)); last = performance.now(); if (cur[kind] !== token) return undefined; }
  }
}
const bufs = o => Object.values(o).filter(v => ArrayBuffer.isView(v)).map(v => v.buffer);
onmessage = async ev => {
  const d = ev.data;
  try {
    if (d.type === 'load') {
      const token = ++cur.load; cur.samples++; cur.cache++; let bmp;
      try { bmp = await createImageBitmap(d.blob, { imageOrientation: 'from-image' }); } catch (e) { bmp = await createImageBitmap(d.blob); }
      let m; try { m = await run(E.loadGen(sess, bmp, d.perf), 'load', token); } finally { bmp.close(); }
      if (m === undefined || cur.load !== token) return;
      const mm = Object.assign({}, m); delete mm.subj;
      postMessage({ id: d.id, m: mm }, bufs(mm));
    } else if (d.type === 'samples') {
      const token = ++cur.samples; cur.cache++;
      const res = await run(E.samplesGen(sess, d.p), 'samples', token);
      if (res === undefined || cur.samples !== token) return;
      postMessage({ id: d.id, res }, bufs(res));
    } else if (d.type === 'cache') {
      const token = ++cur.cache;
      const res = await run(E.cacheGen(sess, d.p), 'cache', token);
      if (res === undefined || cur.cache !== token) { if (res) { res.st.close(); res.hair.close(); } return; }
      postMessage({ id: d.id, res }, [res.st, res.hair]);
    }
  } catch (e) { postMessage({ id: d.id, error: String((e && e.message) || e) }); }
};`;

const engine = (() => {
  const canWorker = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap !== 'undefined' && typeof Blob !== 'undefined' && (() => {
    try { const c = new OffscreenCanvas(1, 1); return !!c.getContext('2d') && typeof c.transferToImageBitmap === 'function'; } catch (e) { return false; } })();
  let worker = null, useWorker = canWorker, nextId = 1, local = null, sess = null;
  const waits = new Map(), ctls = { load: null, samples: null, cache: null };
  function spawn() {
    if (worker || !useWorker) return worker;
    try {
      const src = 'const hiTarget=(' + hiTarget.toString() + ');\nconst E=(' + ENGINE.toString() + ')(hiTarget);\n' + WORKER_GLUE;
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      worker = new Worker(url); URL.revokeObjectURL(url);
      worker.onmessage = ev => { const d = ev.data, w = waits.get(d.id); if (!w) { if (d.res) { freeImg(d.res.st); freeImg(d.res.hair); } return; } waits.delete(d.id); if (d.error) w.reject(new Error(d.error)); else w.resolve(d); };
      worker.onerror = ev => { console.warn('Worker unavailable, using the main thread:', ev.message); useWorker = false; worker = null; for (const [, w] of waits) w.reject(Object.assign(new Error('worker'), { workerDead: true })); waits.clear(); };
    } catch (e) { useWorker = false; worker = null; }
    return worker;
  }
  function post(kind, msg, transfer) {
    const id = nextId++;
    for (const [k, w] of waits) if (w.kind === kind) waits.delete(k);          // a newer request of the same kind supersedes the old one
    return new Promise((resolve, reject) => { waits.set(id, { kind, resolve, reject }); worker.postMessage(Object.assign({ id, type: kind }, msg), transfer || []); });
  }
  function localEngine() { if (!local) { local = ENGINE(hiTarget); sess = local.session(); } return local; }
  const stopLocal = kinds => { for (const k of kinds) { if (ctls[k]) ctls[k].stop = true; ctls[k] = { stop: false }; } return ctls; };
  async function decode(blob) {          // main-thread fallback decode (EXIF orientation applied by the browser)
    if (typeof createImageBitmap !== 'undefined') { try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch (e) { try { return await createImageBitmap(blob); } catch (e2) { /* fall through to <img> */ } } }
    const url = URL.createObjectURL(blob);
    try { const img = new Image(); img.src = url; await img.decode(); return img; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  return {
    mode: () => (useWorker ? 'worker' : 'main-thread'),
    async load(blob, perf) {
      if (spawn()) { try { const d = await post('load', { blob, perf }); return d.m; } catch (e) { if (!e.workerDead) throw e; } }
      const E = localEngine(), ct = stopLocal(['load', 'samples', 'cache']), src = await decode(blob);
      try { const m = await drive(E.loadGen(sess, src, perf), 8, ct.load); return m; } finally { if (src.close) src.close(); }
    },
    async samples(p) {
      if (spawn()) { try { return (await post('samples', { p })).res; } catch (e) { if (!e.workerDead) throw e; return undefined; } }
      const E = localEngine(), ct = stopLocal(['samples', 'cache']); return drive(E.samplesGen(sess, p), 8, ct.samples);
    },
    async cache(p) {
      if (spawn()) { try { return (await post('cache', { p }, [p.hairM.buffer])).res; } catch (e) { if (!e.workerDead) throw e; return undefined; } }
      const E = localEngine(), ct = stopLocal(['cache']); return drive(E.cacheGen(sess, p), 8, ct.cache);
    }
  };
})();

// ======================================================================
// ENGINE: all pixel work (decode -> analyse -> full-resolution matte -> drone sampling -> photographic layer).
// It has no DOM dependency: it runs inside a Web Worker (built from this function's source, so it also works when
// index.html is opened straight from disk) and falls back to the main thread, time-sliced, when workers or
// OffscreenCanvas are not available. Generators yield at small intervals so either driver can pace / cancel them.
// ======================================================================
function ENGINE(hiTarget) {
  'use strict';
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const sm3 = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const pct = (arr, p) => { if (!arr.length) return 0; const s = Float32Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  const IN_WORKER = typeof document === 'undefined';
  const mkCanvas = (w, h) => { if (IN_WORKER) return new OffscreenCanvas(w, h); const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const finish = cv => IN_WORKER ? cv.transferToImageBitmap() : cv;          // worker: hand back an ImageBitmap (GPU friendly, transferable)
  const LUT_N = 512, EXP_LUT = new Float32Array(LUT_N + 1);
  for (let i = 0; i <= LUT_N; i++) EXP_LUT[i] = Math.exp(-0.5 * (i / LUT_N) * 6.25);   // gaussian, q = d^2/sigma^2 in 0..6.25
  const fadeAt = (m, yl) => m.frame.min + (1 - m.frame.min) * sm3(0, 1, (m.h * m.frame.end - yl) / (m.h * m.frame.len));   // bottom feather of the portrait

  // ---- reading the photo (coarse 360 px pass: subject, face, background colours) ----
  function readPhoto(img) {
    const IW = img.naturalWidth || img.width, IH = img.naturalHeight || img.height;
    return trimToSubject(analyse(img, 0, 0, IW, IH));     // the WHOLE frame is analysed - never re-cropped around the face
  }
  // Only margins that are completely empty after the background cut-out (nothing would be drawn there) are trimmed, and only when
  // they are large (>40% of the frame). Every visible pixel of the subject stays; the portrait just gets to use the screen.
  function trimToSubject(m) {
    const w = m.w, h = m.h; let x0 = w, x1 = -1, y0 = h, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m.bust[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return m;
    const pad = Math.ceil(0.03 * Math.max(x1 - x0 + 1, y1 - y0 + 1));
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
    const nw = x1 - x0 + 1, nh = y1 - y0 + 1; if (nw * nh > 0.6 * w * h) return m;
    const cut = (a, T) => { const o = new T(nw * nh); for (let y = 0; y < nh; y++) o.set(a.subarray((y0 + y) * w + x0, (y0 + y) * w + x0 + nw), y * nw); return o; };
    const kx = m.crop.sw / w, ky = m.crop.sh / h, f = m.face;
    return Object.assign({}, m, { w: nw, h: nh, R: cut(m.R, Float32Array), G: cut(m.G, Float32Array), B: cut(m.B, Float32Array), L: cut(m.L, Float32Array),
      bust: cut(m.bust, Uint8Array), skin: cut(m.skin, Uint8Array), subj: null, face: Object.assign({}, f, { cx: f.cx - x0, cy: f.cy - y0 }), top: Math.max(0, m.top - y0),
      crop: { sx: m.crop.sx + x0 * kx, sy: m.crop.sy + y0 * ky, sw: nw * kx, sh: nh * ky }, trimmed: true });
  }

  function hasAlphaImg(d, n) { let c = 0; for (let i = 0; i < n; i++) if (d[i * 4 + 3] < 200) c++; return c > n * 0.02; }
  function analyse(img, sx, sy, sw, sh) {
    // segmentation / face-finding only needs a coarse view; every pixel-level job uses the hi-res layer (buildHiRes)
    const w = 360, h = Math.max(8, Math.round(360 * sh / sw)), n = w * h;
    const aCv = scaleCanvas(img, sx, sy, sw, sh, w, h), d = aCv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    aCv.width = aCv.height = 0;
    const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), A = new Uint8Array(n), Y = new Float32Array(n);
    let nTr = 0; for (let i = 0; i < n; i++) if (d[i*4+3] < 200) nTr++;
    const hasAlpha = nTr > n * 0.02;                      // PNG / cut-out with real transparency: its alpha is used as the matte later
    for (let i = 0; i < n; i++) {
      const a = d[i*4+3] / 255, k = hasAlpha ? 255 * (1 - a) : 0;           // transparent areas count as white background for the coarse pass
      R[i] = d[i*4] * (hasAlpha ? a : 1) + k; G[i] = d[i*4+1] * (hasAlpha ? a : 1) + k; B[i] = d[i*4+2] * (hasAlpha ? a : 1) + k; A[i] = d[i*4+3]; Y[i] = .299*R[i] + .587*G[i] + .114*B[i];
    }

    // a) learn the background colours (top 3 rows + outer 3 columns of the upper 62%)
    const samples = [];
    for (let y = 0; y < 3; y++) for (let x = 0; x < w; x++) samples.push(y * w + x);
    for (let y = 0; y < h * 0.62; y++) for (let x = 0; x < 3; x++) { samples.push(y * w + x); samples.push(y * w + w - 1 - x); }
    const S = samples.filter(i => A[i] >= 128);
    const bg = new Float32Array(n).fill(1e9); let tol = 40, keptC = [];
    if (S.length > 20) {
      const cen = [[R[S[0]], G[S[0]], B[S[0]]]];
      while (cen.length < 4) {                       // farthest-point starting centres
        let bi = 0, bd = -1;
        for (let j = 0; j < S.length; j += 3) { const i = S[j]; let md = 1e9; for (const c0 of cen) md = Math.min(md, Math.hypot(R[i]-c0[0], G[i]-c0[1], B[i]-c0[2])); if (md > bd) { bd = md; bi = i; } }
        cen.push([R[bi], G[bi], B[bi]]);
      }
      let cnt = [0,0,0,0];
      for (let it = 0; it < 10; it++) {               // k-means, k=4, 10 iterations
        const sum = [[0,0,0],[0,0,0],[0,0,0],[0,0,0]]; cnt = [0,0,0,0];
        for (const i of S) { let b = 0, bd = 1e9; for (let k = 0; k < 4; k++) { const dd = Math.hypot(R[i]-cen[k][0], G[i]-cen[k][1], B[i]-cen[k][2]); if (dd < bd) { bd = dd; b = k; } } cnt[b]++; sum[b][0] += R[i]; sum[b][1] += G[i]; sum[b][2] += B[i]; }
        for (let k = 0; k < 4; k++) if (cnt[k]) cen[k] = [sum[k][0]/cnt[k], sum[k][1]/cnt[k], sum[k][2]/cnt[k]];
      }
      let kept = cen.filter((c0, k) => cnt[k] >= 0.1 * S.length);
      if (!kept.length) kept = [cen[cnt.indexOf(Math.max(...cnt))]];
      keptC = kept;
      const dist = i => { let md = 1e9; for (const c0 of kept) md = Math.min(md, Math.hypot(R[i]-c0[0], G[i]-c0[1], B[i]-c0[2])); return md; };
      for (let i = 0; i < n; i++) bg[i] = dist(i);
      tol = clamp(pct(S.map(i => bg[i]), 0.85) * 1.6 + 16, 24, 72);
    }
    const inOval = (x, y, o) => { const a = (x - o.cx) / o.rx, b = (y - o.cy) / o.ry; return a*a + b*b <= 1; };

    // flood-fill the background from the borders, never entering the protected oval; keep the largest piece
    function segment(prot) {
      const isBg = new Uint8Array(n), st = [], Dmax = clamp(3 * tol, 80, 130);
      // background = connected to the frame border AND (close to the border colours OR a smooth continuation of a neighbouring background pixel:
      // vignetting, wall / sky gradients). Strong edges - the subject's outline - stop it.
      const tryPush = (i, from) => {
        if (isBg[i]) return; if (prot && inOval(i % w, (i / w) | 0, prot)) return;
        if (A[i] < 128 || bg[i] < tol || (from !== undefined && bg[i] < Dmax && !skinPx(i) && Math.abs(R[i] - R[from]) + Math.abs(G[i] - G[from]) + Math.abs(B[i] - B[from]) <= 14)) { isBg[i] = 1; st.push(i); } };
      for (let x = 0; x < w; x++) { tryPush(x); tryPush((h-1)*w + x); }
      for (let y = 0; y < h; y++) { tryPush(y*w); tryPush(y*w + w - 1); }
      while (st.length) { const i = st.pop(), px = i % w; if (px > 0) tryPush(i-1, i); if (px < w-1) tryPush(i+1, i); if (i >= w) tryPush(i-w, i); if (i < n-w) tryPush(i+w, i); }
      const lab = new Int32Array(n); let best = 0, bestL = 0, nl = 0;
      for (let i = 0; i < n; i++) {
        if (isBg[i] || lab[i]) continue;
        nl++; let c0 = 0; lab[i] = nl; st.push(i);
        while (st.length) { const j = st.pop(); c0++; const px = j % w;
          const nb = [px > 0 ? j-1 : -1, px < w-1 ? j+1 : -1, j >= w ? j-w : -1, j < n-w ? j+w : -1];
          for (const q of nb) if (q >= 0 && !isBg[q] && !lab[q]) { lab[q] = nl; st.push(q); } }
        if (c0 > best) { best = c0; bestL = nl; }
      }
      const frac = best / n; if (frac < 0.05 || frac > 0.92) return null;
      const mk = new Uint8Array(n); for (let i = 0; i < n; i++) mk[i] = lab[i] === bestL ? 1 : 0;
      return mk;
    }

    // b) face finding (YCbCr skin test, works for light and dark skin)
    function findFace(subj) {
      let sy0 = h, sy1 = 0, cnt = 0, spread = 0;
      for (let i = 0; i < n; i++) if (subj[i]) { const y = (i / w) | 0; if (y < sy0) sy0 = y; if (y > sy1) sy1 = y; cnt++; spread += Math.max(R[i],G[i],B[i]) - Math.min(R[i],G[i],B[i]); }
      if (!cnt) return null;
      const grey = spread / cnt < 16;
      const cand = new Uint8Array(n);
      if (!grey) {
        const skinY = [];
        for (let i = 0; i < n; i++) if (subj[i] && isSkin(i)) skinY.push(Y[i]);
        const thr = 0.55 * pct(skinY, 0.9);
        for (let i = 0; i < n; i++) if (subj[i] && isSkin(i) && Y[i] > thr) cand[i] = 1;
      } else {
        const lim = sy0 + 0.7 * (sy1 - sy0), up = [];
        for (let i = 0; i < n; i++) if (subj[i] && ((i / w) | 0) <= lim) up.push(Y[i]);
        const thr = pct(up, 0.62);
        for (let i = 0; i < n; i++) if (subj[i] && ((i / w) | 0) <= lim && Y[i] > thr) cand[i] = 1;
      }
      function isSkin(i) { const r = R[i], g = G[i], b = B[i], cb = 128 - .1687*r - .3313*g + .5*b, cr = 128 + .5*r - .4187*g - .0813*b; return Y[i] > 30 && cr > 136 && cr < 178 && cb > 80 && cb < 132 && r > b; }
      // connected blobs
      const seen = new Uint8Array(n), minSize = Math.max(30, 0.0004 * n); let best = null, bestScore = 0;
      for (let i = 0; i < n; i++) {
        if (!cand[i] || seen[i]) continue;
        const px = [], st = [i]; seen[i] = 1; let x0 = w, x1 = 0, y0 = h, y1 = 0;
        while (st.length) { const j = st.pop(); px.push(j); const x = j % w, y = (j / w) | 0;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          if (x > 0 && cand[j-1] && !seen[j-1]) { seen[j-1] = 1; st.push(j-1); } if (x < w-1 && cand[j+1] && !seen[j+1]) { seen[j+1] = 1; st.push(j+1); }
          if (y > 0 && cand[j-w] && !seen[j-w]) { seen[j-w] = 1; st.push(j-w); } if (y < h-1 && cand[j+w] && !seen[j+w]) { seen[j+w] = 1; st.push(j+w); } }
        if (px.length < minSize) continue;
        const bw = x1 - x0 + 1, bh = y1 - y0 + 1, ar = bh / bw, fill = px.length / (bw * bh);
        const shape = (ar >= 0.7 && ar <= 3 ? 1 : 0.35) * (fill > 0.4 ? 1 : fill > 0.25 ? 0.6 : 0.3);
        const edge = (x0 === 0 || x1 === w-1 || y0 === 0 || y1 === h-1) ? 0.12 : 1;
        const big = px.length > 0.25 * n ? 0.1 : 1;
        const cen = 1 - 0.8 * Math.min(1, Math.abs((x0 + x1) / 2 - w / 2) / (w / 2));
        const top = 1 - 0.7 * clamp((y0 - sy0) / Math.max(1, sy1 - sy0), 0, 1);
        const sc = Math.sqrt(px.length) * shape * edge * big * cen * top;
        if (sc > bestScore) { bestScore = sc; best = { px, x0, x1, y0, y1, bh }; }
      }
      if (!best) return null;
      // size the face from the TOP 45% of rows (before neck / shoulders)
      const rows = Math.max(1, Math.floor(0.45 * best.bh)), mn = {}, mx = {};
      for (const j of best.px) { const y = (j / w) | 0, x = j % w; if (y - best.y0 >= rows) continue; if (!(y in mn) || x < mn[y]) mn[y] = x; if (!(y in mx) || x > mx[y]) mx[y] = x; }
      const ws = [], mids = []; for (const y in mn) { ws.push(mx[y] - mn[y] + 1); mids.push((mx[y] + mn[y]) / 2); }
      const fw = Math.max(8, pct(ws, 0.7)), fh = 1.32 * fw, top = best.y0 - 0.08 * fw;
      return mk(mids.reduce((a, b) => a + b, 0) / mids.length, top + fh / 2, fw, fh);
    }
    function mk(cx, cy, fw, fh) { return { cx, cy, w: fw, h: fh, rx: fw / 2 * 1.06, ry: fh / 2 * 1.06 }; }

    // pass 1 (protect a generic centre oval), then pass 2 (protect the real face)
    // a busy / multi-coloured background (the border colours spread far beyond one or two clusters) cannot be cut out reliably by colour:
    // then the whole photograph is kept (feathered at the frame) instead of producing a broken cut-out.
    const fullFrame = !hasAlphaImg(d, n) && tol >= 55;
    const skinPx = i => { const r = R[i], g = G[i], b = B[i], cb = 128 - .1687*r - .3313*g + .5*b, cr = 128 + .5*r - .4187*g - .0813*b; return Y[i] > 30 && cr > 136 && cr < 178 && cb > 80 && cb < 132 && r > b; };
    const skinFrac = f => { let c = 0, t = 0; for (let i = 0; i < n; i++) if (inOval(i % w, (i / w) | 0, { cx: f.cx, cy: f.cy, rx: f.rx * .8, ry: f.ry * .8 })) { t++; if (skinPx(i)) c++; } return t ? c / t : 0; };
    let subj = fullFrame ? null : segment({ cx: w * .5, cy: h * .42, rx: w * .13, ry: h * .18 });   // default: subject in the middle of the frame
    let face = findFace(subj || new Uint8Array(n).fill(1));
    if (!fullFrame && (!subj || skinFrac(face) < 0.45)) {          // no skin-coloured face where a centred subject would be: the person is elsewhere in the frame
      const s1 = segment(null);                                     // so do not assume (and protect) an oval in the middle
      if (s1) { const f1 = findFace(s1); if (f1 && skinFrac(f1) > skinFrac(face)) { subj = s1; face = f1; } }
    }
    if (face && subj) { const s2 = segment({ cx: face.cx, cy: face.cy, rx: face.rx * 1.2, ry: face.ry * 1.2 }); if (s2) { subj = s2; face = findFace(s2) || face; } else subj = null; }
    if (!face) face = mk(w * .5, h * .42, w * .26, w * .26 * 1.32);
    if (!subj && fullFrame) subj = new Uint8Array(n).fill(1);
    if (!subj) {   // can't separate: soft head-and-shoulders oval around the face
      subj = new Uint8Array(n);
      const head = { cx: face.cx, cy: face.cy - face.h * .08, rx: face.w * .8, ry: face.h * .78 };
      const sho = { cx: face.cx, cy: face.cy + face.h * 1.9, rx: face.w * 2.2, ry: face.h * 1.3 };
      for (let i = 0; i < n; i++) { const x = i % w, y = (i / w) | 0; if (inOval(x, y, head) || inOval(x, y, sho)) subj[i] = 1; }
    }

    // d) exposure: stretch 2%..98.5%, gamma so the face's 60th percentile sits at 0.66
    const Ls = [], fL = [];
    for (let i = 0; i < n; i++) if (subj[i]) { Ls.push(Y[i] / 255); if (inOval(i % w, (i / w) | 0, face)) fL.push(Y[i] / 255); }
    const lo = pct(Ls, 0.02), hi = Math.max(lo + 0.05, pct(Ls, 0.985));
    const st1 = v => clamp((v - lo) / (hi - lo), 0, 1);
    const f60 = clamp(pct(fL.map(st1), 0.6), 0.05, 0.95), gam = Math.log(0.66) / Math.log(f60);
    const Ln = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const old = Math.max(Y[i] / 255, 0.004), nl = Math.pow(st1(old), gam), k = nl / old;
      R[i] = Math.min(255, R[i] * k); G[i] = Math.min(255, G[i] * k); B[i] = Math.min(255, B[i] * k);
      Ln[i] = (.299*R[i] + .587*G[i] + .114*B[i]) / 255;
    }
    // e) skin map from the face's average colour (centre half of the oval)
    let ar = 0, ag = 0, ab = 0, al = 0, ac = 0;
    for (let i = 0; i < n; i++) if (inOval(i % w, (i / w) | 0, { cx: face.cx, cy: face.cy, rx: face.rx * .5, ry: face.ry * .5 })) { ar += R[i]; ag += G[i]; ab += B[i]; al += Ln[i]; ac++; }
    ac = Math.max(1, ac); ar /= ac; ag /= ac; ab /= ac; al /= ac;
    const FACE_L = Math.max(0.3, al), skin = new Uint8Array(n);
    for (let i = 0; i < n; i++) skin[i] = (Math.hypot(R[i]-ar, G[i]-ag, B[i]-ab) < 62 && Ln[i] > 0.6 * al) ? 1 : 0;
    // f) bust shape: the straight photo bottom becomes a gentle curve with rounded shoulders
    // bust-style framing (face fills the frame): classic rounded bottom + strong fade. Wider framing (full body, small person):
    // the whole picture is kept - almost no curve, only a thin feather at the bottom edge.
    const bustLike = face.h / h >= 0.26, frame = bustLike ? { end: 0.985, len: 0.2, min: 0.12, amp: 0.06 } : { end: 0.999, len: 0.05, min: 0.45, amp: 0.01 };
    const bust = new Uint8Array(n); let sy0 = h;
    for (let i = 0; i < n; i++) { if (!subj[i]) continue; const x = i % w, y = (i / w) | 0, dx = (x - face.cx) / (w / 2); if (y < h * frame.end - h * frame.amp * dx * dx) { bust[i] = 1; if (y < sy0) sy0 = y; } }
    return { w, h, R, G, B, L: Ln, subj, bust, skin, face, FACE_L, top: sy0, frame,
             crop: { sx, sy, sw, sh }, tone: { lo, hi, gam }, bgc: keptC, bgtol: tol, hasAlpha, fullFrame };
  }


  // area-correct downscale: the browser's high-quality (mip-mapped) resampler, in steps of at most 4x so a 48 MP photo never needs a giant intermediate
  function scaleCanvas(img, sx, sy, sw, sh, tw, th) {
    let cur = img, cx = sx, cy = sy, cw = sw, ch = sh;
    while (cw / tw > 4 || ch / th > 4) {
      const nw = Math.max(tw, Math.ceil(cw / 4)), nh = Math.max(th, Math.ceil(ch / 4)), t = mkCanvas(nw, nh), g = t.getContext('2d');
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(cur, cx, cy, cw, ch, 0, 0, nw, nh);
      if (cur !== img) cur.width = cur.height = 0;                         // free the previous step immediately
      cur = t; cx = cy = 0; cw = nw; ch = nh;
    }
    const out = mkCanvas(tw, th), g = out.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(cur, cx, cy, cw, ch, 0, 0, tw, th);
    if (cur !== img) cur.width = cur.height = 0;
    return out;
  }
  function blur3(a, w, h) {
    const o = new Float32Array(a.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += a[clamp(y + j, 0, h - 1) * w + clamp(x + i, 0, w - 1)];
      o[y * w + x] = s / 9;
    }
    return o;
  }
  // O(N) 1-D morphology on a 0/1 plane. erosion: out=1 iff every pixel within +-rad is 1; dilation: out=1 iff any pixel within +-rad is 1.
  // Pixels outside the plane count as `edge`.
  function morph1D(inp, out, w, h, rad, horiz, ero, edge) {
    const len = horiz ? w : h, lines = horiz ? h : w, st = horiz ? 1 : w, ls = horiz ? w : 1, t = ero ? 0 : 1, BIG = 1e9, f = new Int32Array(len);
    for (let l = 0; l < lines; l++) {
      const base = l * ls; let d = edge === t ? 0 : BIG;
      for (let j = 0; j < len; j++) { d = inp[base + j * st] === t ? 0 : d + 1; f[j] = d; }
      d = edge === t ? 0 : BIG;
      for (let j = len - 1; j >= 0; j--) { d = inp[base + j * st] === t ? 0 : d + 1; const near = Math.min(d, f[j]) <= rad; out[base + j * st] = ero ? (near ? 0 : 1) : (near ? 1 : 0); }
    }
  }

  // Builds: a photo layer of up to hiPx pixels with a soft subject matte (the coarse mask decides inside/outside, the real
  // colours decide the thin edge band; PNG/alpha photos use their own alpha), edge-colour clean-up, gentle tone curve,
  // and a gradient plane used for adaptive sampling. Memory: 4 B/px colour + 1 B/px gradient kept; ~6 B/px of temporary planes.
  function* buildHiResGen(img, m, perf) {
    const cr = m.crop, aw = m.w, ah = m.h, n = aw * ah, aspect = cr.sh / cr.sw;
    let hw = Math.max(aw, hiTarget(Math.round(cr.sw), aspect, perf)); const hh = Math.max(8, Math.round(hw * aspect)), N2 = hw * hh, kS = hw / 1424;
    m.hiInfo = { srcW: Math.round(cr.sw), srcH: Math.round(cr.sh), w: hw, h: hh, px: N2 };
    const srcCv = scaleCanvas(img, cr.sx, cr.sy, cr.sw, cr.sh, hw, hh), src = srcCv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, hw, hh).data;
    srcCv.width = srcCv.height = 0;                       // release the canvas backing store at once
    if (img.close) img.close();                           // the decoded full-size bitmap (192 MB for 48 MP) is no longer needed: free it before the heavy passes allocate
    yield 0;
    let cm = new Float32Array(n); for (let i = 0; i < n; i++) cm[i] = m.bust[i];
    cm = blur3(blur3(cm, aw, ah), aw, ah);
    const hasAlpha = !!m.hasAlpha, bgc = m.bgc || [], tol = m.bgtol || 40, hasBg = bgc.length > 0 && !hasAlpha && !m.fullFrame;
    let bi = 0;
    const dist = (r, g, b) => { let md = 1e9; for (let k = 0; k < bgc.length; k++) { const c0 = bgc[k], dr = r - c0[0], dg = g - c0[1], db = b - c0[2], dd = dr * dr + dg * dg + db * db; if (dd < md) { md = dd; bi = k; } } return Math.sqrt(md); };
    let dFg = 150;
    if (hasBg) {
      const ds = [];
      for (let y = 0; y < ah; y += 3) for (let x = 0; x < aw; x += 3) if (cm[y * aw + x] > 0.97) {
        const hx = Math.min(hw - 1, Math.round((x + .5) * hw / aw)), hy = Math.min(hh - 1, Math.round((y + .5) * hh / ah)), o = (hy * hw + hx) * 4;
        ds.push(dist(src[o], src[o + 1], src[o + 2]));
      }
      if (ds.length > 30) dFg = clamp(pct(ds, 0.3), 90, 260);
    }
    const lowT = tol * 0.75, highT = Math.max(lowT + 25, Math.min(dFg * 0.9, 210));   // fully solid only when clearly NOT a mix with the background
    // gentle tone: half-strength levels + half-strength face-exposure gamma on luminance only (chroma is kept), no clipping of highlights
    const T = m.tone, gE = clamp(1 + (T.gam - 1) * 0.55, 0.78, 1.3), lo2 = T.lo * 0.5, hi2 = T.hi + (1 - T.hi) * 0.5;
    const lut = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const y = Math.max(i / 1023, 0.004), nl = Math.pow(clamp((y - lo2) / (hi2 - lo2), 0, 1), gE); lut[i] = clamp(nl / y, 0.4, 2.6); }
    const skinRGB = (r, g, b) => { const y = .299 * r + .587 * g + .114 * b, cb = 128 - .1687 * r - .3313 * g + .5 * b, cr = 128 + .5 * r - .4187 * g - .0813 * b; return y > 30 && cr > 136 && cr < 178 && cb > 80 && cb < 132 && r > b; };
    const sxm = aw / hw, sym = ah / hh, fz = m.face, faceZone = (x, y) => { const a1 = (x - fz.cx) / (fz.rx * 0.95), b1 = (y - fz.cy) / (fz.ry * 0.95); return a1 * a1 + b1 * b1 <= 1; };
    const AL = new Uint8Array(N2), BI = hasBg ? new Uint8Array(N2) : null, FL = new Uint8Array(N2);   // alpha, nearest bg colour, flags: 0 none, 1 inside coarse mask, 3 ramp band
    // pass A: coarse mask (smooth) decides inside / outside; the real colours decide the thin band around it
    for (let y = 0; y < hh; y++) {
      if ((y & 31) === 0) yield 0;
      const fy = clamp((y + .5) * sym - .5, 0, ah - 1), y0 = fy | 0, y1 = Math.min(ah - 1, y0 + 1), wy = fy - y0;
      for (let x = 0; x < hw; x++) {
        const i = y * hw + x, o = i * 4;
        if (hasAlpha) { const a = src[o + 3]; if (a > 5) { FL[i] = 1; AL[i] = a; } continue; }   // PNG / cut-out photo: its own alpha IS the matte
        const fx = clamp((x + .5) * sxm - .5, 0, aw - 1), x0 = fx | 0, x1 = Math.min(aw - 1, x0 + 1), wx = fx - x0;
        const s = (cm[y0 * aw + x0] * (1 - wx) + cm[y0 * aw + x1] * wx) * (1 - wy) + (cm[y1 * aw + x0] * (1 - wx) + cm[y1 * aw + x1] * wx) * wy;
        if (s < 0.04) continue;
        let al = 1, prot = false;
        if (hasBg) {
        al = sm3(lowT, highT, dist(src[o], src[o + 1], src[o + 2])); BI[i] = bi;
        if (al > 0.12 && al < 0.85 && s >= 0.5) { const lx = Math.min(aw - 1, (x * sxm) | 0), ly = Math.min(ah - 1, (y * sym) | 0); if (faceZone(lx, ly) && (m.skin[ly * aw + lx] || skinRGB(src[o], src[o + 1], src[o + 2]))) { al = 1; prot = true; } }   // skin inside the face is never background (beige walls, light skin)
        } else if (s < 0.96) al = sm3(0.3, 0.9, s);
        if (m.fullFrame) al *= sm3(0, 1, Math.min(x, hw - 1 - x, y) / (0.035 * hw));   // feathered frame edge
        if (s < 0.96 && hasBg) al = sm3(0.12, 0.9, al);   // slightly steeper edge; fringe colour is handled in pass C
        if (s >= 0.96 && al > 0.85) al = 1;               // interior: anything that is clearly not background is fully solid (no iso-contour patches in bright skin)
        FL[i] = s < 0.96 ? 3 : prot ? 5 : 1; AL[i] = al * 255;
        if (s < 0.96 && al < 0.02) FL[i] = 0;
      }
    }
    // pass A2: below the chin, thin background-coloured structures (white collar piping, stripes, logos) that the coarse mask dropped
    // are kept when they are enclosed by the subject: "thin" = disappears under an opening (erode + dilate) of the background-coloured area.
    const yChin = Math.min(hh - 1, Math.round((m.face.cy + m.face.h * 0.5) * hh / ah));
    if (hasBg) {
      const y0r = Math.max(0, Math.min(hh - 2, yChin - Math.round(0.03 * hh))), rh = hh - y0r, Rr = clamp(Math.round(hw / 230), 3, 14);
      const bgl = new Uint8Array(hw * rh), t1 = new Uint8Array(hw * rh), t2 = new Uint8Array(hw * rh);
      for (let y = 0; y < rh; y++) { if ((y & 31) === 0) yield 0; for (let x = 0; x < hw; x++) { const o = ((y0r + y) * hw + x) * 4; bgl[y * hw + x] = dist(src[o], src[o + 1], src[o + 2]) < lowT ? 1 : 0; } }
      morph1D(bgl, t1, hw, rh, Rr, true, true, 1); yield 0; morph1D(t1, t2, hw, rh, Rr, false, true, 1); yield 0;
      morph1D(t2, t1, hw, rh, Rr + 1, true, false, 0); yield 0; morph1D(t1, t2, hw, rh, Rr + 1, false, false, 0); yield 0;   // t2 = opened background = "real" background
      // closed coarse mask (fills gaps up to ~6 analysis px) tells us the structure sits inside the subject
      const cl = new Uint8Array(n), cl2 = new Uint8Array(n);
      for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) { let v = 0; for (let q = -3; q <= 3 && !v; q++) for (let r2 = -3; r2 <= 3; r2++) { const xx = x + q, yy = y + r2; if (xx >= 0 && yy >= 0 && xx < aw && yy < ah && m.bust[yy * aw + xx]) { v = 1; break; } } cl[y * aw + x] = v; }
      for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) { let v = 1; for (let q = -3; q <= 3 && v; q++) for (let r2 = -3; r2 <= 3; r2++) { const xx = x + q, yy = y + r2; if (xx < 0 || yy < 0 || xx >= aw || yy >= ah || !cl[yy * aw + xx]) { v = 0; break; } } cl2[y * aw + x] = v; }
      const cand = t1; cand.fill(0);
      for (let y = 0; y < rh; y++) { if ((y & 31) === 0) yield 0; for (let x = 0; x < hw; x++) {
        const i = (y0r + y) * hw + x; if ((FL[i] && AL[i] >= 128) || !bgl[y * hw + x] || t2[y * hw + x]) continue;
        if (!cl2[Math.min(ah - 1, ((y0r + y) * ah / hh) | 0) * aw + Math.min(aw - 1, (x * aw / hw) | 0)]) continue;
        cand[y * hw + x] = 1;
      } }
      // keep only long thin components (piping, stripes); compact blobs are background notches, not fabric detail
      const stk = new Int32Array(hw * rh), minLen = 30 * kS;
      for (let s0 = 0; s0 < cand.length; s0++) {
        if (cand[s0] !== 1) continue;
        if ((s0 & 0xfffff) === 0) yield 0;
        let sp3 = 0, cnt = 0, x0c = hw, x1c = 0, y0c = rh, y1c = 0; const comp = []; stk[sp3++] = s0; cand[s0] = 2;
        while (sp3 > 0) { const j = stk[--sp3]; comp.push(j); cnt++; const x = j % hw, y = (j / hw) | 0;
          if (x < x0c) x0c = x; if (x > x1c) x1c = x; if (y < y0c) y0c = y; if (y > y1c) y1c = y;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= hw || yy >= rh) continue; const k = yy * hw + xx; if (cand[k] === 1) { cand[k] = 2; stk[sp3++] = k; } } }
        const len = Math.hypot(x1c - x0c + 1, y1c - y0c + 1);
        if (len >= minLen && len * len / cnt >= 5.5) for (const j of comp) { const i = (y0r + ((j / hw) | 0)) * hw + (j % hw); FL[i] = 1; AL[i] = 255; }
      }
    }
    yield 0;
    // pass B: background that the coarse mask kept (e.g. the protected face oval) is removed if it is background-coloured
    // AND connected to the real outside; flood fill at full resolution from the ramp band inwards.
    const P1 = new Uint8Array(N2), P2 = new Uint8Array(N2);          // scratch planes reused below
    if (hasBg) {
      const BG = P1, st = new Int32Array(N2); let sp2 = 0;
      for (let i = 0; i < N2; i++) if (FL[i] === 0 || (FL[i] === 3 && AL[i] < 128)) { BG[i] = 1; st[sp2++] = i; }
      let guard = 0;
      const Dmax = clamp(3 * tol, 80, 130);
      // a pixel joins the background if it is background-coloured, OR if it continues a smooth gradient from a neighbour that already is
      // (wall / sky falloff, vignetting) and is still far from any subject-like colour; strong edges and the protected face stop it
      const joins = (i, j) => {
        if (BG[j] || !FL[j] || (FL[j] & 4)) return false;
        if (AL[j] < 128) return true;
        const a = i * 4, b = j * 4, dd = Math.abs(src[a] - src[b]) + Math.abs(src[a + 1] - src[b + 1]) + Math.abs(src[a + 2] - src[b + 2]);
        return dd <= 20 && !skinRGB(src[b], src[b + 1], src[b + 2]) && dist(src[b], src[b + 1], src[b + 2]) < Dmax;
      };
      while (sp2 > 0) {
        if ((++guard & 0x3ffff) === 0) yield 0;
        const i = st[--sp2], x = i % hw; let j;
        if (x > 0) { j = i - 1; if (joins(i, j)) { BG[j] = 1; st[sp2++] = j; } }
        if (x < hw - 1) { j = i + 1; if (joins(i, j)) { BG[j] = 1; st[sp2++] = j; } }
        if (i >= hw) { j = i - hw; if (joins(i, j)) { BG[j] = 1; st[sp2++] = j; } }
        if (i < N2 - hw) { j = i + hw; if (joins(i, j)) { BG[j] = 1; st[sp2++] = j; } }
      }
      // soft edge: pixels next to removed background keep their colour-based (fractional) alpha, everything else is solid
      const rN = Math.max(2, Math.round(2 * kS));
      morph1D(BG, P2, hw, hh, rN, true, false, 0); yield 0;
      const nearBG = new Uint8Array(N2); morph1D(P2, nearBG, hw, hh, rN, false, false, 0); yield 0;
      for (let i = 0; i < N2; i++) {
        if (!FL[i] || BG[i]) { if (BG[i] && (FL[i] & 1)) AL[i] = 0; continue; }
        if (FL[i] === 1 && AL[i] < 247) AL[i] = nearBG[i] ? 255 * sm3(0.12, 0.9, AL[i] / 255) : 255;
      }
      P1.fill(0); P2.fill(0);
    }
    yield 0;
    // pass C: edge colours, tone, write.
    // The outer ~3 px of the silhouette carry background light (olive / white fringe, also baked into many cut-out photos);
    // their colour is replaced by the colour of the solid subject just inside, while the ALPHA shape (strands, curls) is kept.
    const out = new Uint8ClampedArray(N2 * 4);
    let deep = null;
    if (hasBg) {
      const solid = P1; for (let i = 0; i < N2; i++) solid[i] = (FL[i] && AL[i] >= 250) ? 1 : 0;
      const ER = Math.max(2, Math.round(5 * kS)); morph1D(solid, P2, hw, hh, ER, true, true, 0); yield 0; morph1D(P2, solid, hw, hh, ER, false, true, 0); yield 0; deep = solid;
    }
    const stepW = Math.max(1, Math.round(kS)), winR = 9;
    for (let y = 0; y < hh; y++) {
      if ((y & 31) === 0) yield 0;
      for (let x = 0; x < hw; x++) {
        const i = y * hw + x; if (!FL[i] || AL[i] < 5) continue;
        const o = i * 4, al = AL[i] / 255; let r = src[o], g = src[o + 1], b = src[o + 2];
        if (hasBg && al < 0.97) { const B = bgc[BI[i]], ia = Math.max(al, 0.3); r = clamp((r - (1 - al) * B[0]) / ia, 0, 255); g = clamp((g - (1 - al) * B[1]) / ia, 0, 255); b = clamp((b - (1 - al) * B[2]) / ia, 0, 255); }
        if (hasBg && !deep[i]) {
          let ir = 0, ig = 0, ib = 0, n2 = 0;
          for (let j = -winR; j <= winR; j++) { const yy = y + j * stepW; if (yy < 0 || yy >= hh) continue; for (let q = -winR; q <= winR; q++) { const xx = x + q * stepW; if (xx < 0 || xx >= hw) continue; const k2 = yy * hw + xx; if (deep[k2]) { const o2 = k2 * 4; ir += src[o2]; ig += src[o2 + 1]; ib += src[o2 + 2]; n2++; } } }
          if (n2 >= 6) { const t2 = al < 0.97 ? 0.95 : 0.88; r = r * (1 - t2) + ir / n2 * t2; g = g * (1 - t2) + ig / n2 * t2; b = b * (1 - t2) + ib / n2 * t2; }
        }
        const k = lut[Math.min(1023, ((.299 * r + .587 * g + .114 * b) * 4) | 0)];
        let rr = r * k, gg = g * k, bb = b * k; const mx = Math.max(rr, gg, bb); if (mx > 255) { const q = 255 / mx; rr *= q; gg *= q; bb *= q; }
        out[o] = rr; out[o + 1] = gg; out[o + 2] = bb; out[o + 3] = AL[i];
      }
    }
    // gradient plane (edge strength), computed from the finished colours with a rolling luminance lookup
    const G = new Uint8Array(N2), Yf = (i) => (.299 * out[i * 4] + .587 * out[i * 4 + 1] + .114 * out[i * 4 + 2]) | 0;
    for (let y = 1; y < hh - 1; y++) { if ((y & 31) === 0) yield 0; for (let x = 1; x < hw - 1; x++) { const i = y * hw + x; G[i] = Math.min(255, Math.abs(Yf(i + 1) - Yf(i - 1)) + Math.abs(Yf(i + hw) - Yf(i - hw))); } }
    return { w: hw, h: hh, d: out, G };
  }


  // separable box blur on a float plane (zero outside), used for the detail-restoration step
  function boxBlurF(src, w, h, r) {
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h), k = 1 / (2 * r + 1);
    for (let y = 0; y < h; y++) { let s = 0; const o = y * w;
      for (let x = 0; x <= r && x < w; x++) s += src[o + x];
      for (let x = 0; x < w; x++) { tmp[o + x] = s * k; const a = x + r + 1, b = x - r; if (a < w) s += src[o + a]; if (b >= 0) s -= src[o + b]; } }
    for (let x = 0; x < w; x++) { let s = 0;
      for (let y = 0; y <= r && y < h; y++) s += tmp[y * w + x];
      for (let y = 0; y < h; y++) { out[y * w + x] = s * k; const a = y + r + 1, b = y - r; if (a < h) s += tmp[a * w + x]; if (b >= 0) s -= tmp[b * w + x]; } }
    return out;
  }

  // ---------- adaptive drone sampling ----------
  // Lays a hex lattice over the portrait, area-averages the photo under every drone, and refines cells with detail
  // (eyes, brows, lips, strands, silhouette) 4x. Returns ONLY the animated subset (lead drones + every 5th of the rest);
  // the full set stays inside the engine for the photographic layer.
  function* samplesGen(sess, p) {
    const hi = sess.hi, m = sess.m, pw = p.pw, ph = p.ph, sp = p.sp, scale = p.scale, rowStep = sp * 0.866, pxX = pw / hi.w, pxY = ph / hi.h;
    const cAx = Math.max(0, Math.round(sp / pxX / 2)), cAy = Math.max(0, Math.round(rowStep / pxY / 2)), hAx = Math.max(0, Math.round(cAx / 2)), hAy = Math.max(0, Math.round(cAy / 2));
    let sR = 0, sG = 0, sB = 0, sA = 0, sGr = 0;
    const D = hi.d, HW = hi.w, HH = hi.h, GG = hi.G;
    function sample(hx, hy, ax, ay) {         // area average (bilinear when the cell is under one photo pixel)
      if (ax === 0 && ay === 0) {
        const fx = clamp(hx - .5, 0, HW - 1.001), fy = clamp(hy - .5, 0, HH - 1.001), x0 = fx | 0, y0 = fy | 0, wx = fx - x0, wy = fy - y0;
        let r = 0, g = 0, b = 0, a = 0, gr = 0;
        for (let k = 0; k < 4; k++) {
          const xx = x0 + (k & 1), yy = y0 + (k >> 1), w = ((k & 1) ? wx : 1 - wx) * ((k >> 1) ? wy : 1 - wy), o = (yy * HW + xx) * 4, al = D[o + 3] * w;
          r += D[o] * al; g += D[o + 1] * al; b += D[o + 2] * al; a += al; gr += GG[yy * HW + xx] * w;
        }
        if (a < 1e-3) { sR = sG = sB = sA = 0; sGr = gr; return; }
        sR = r / a; sG = g / a; sB = b / a; sA = a / 255; sGr = gr;
      } else {
        const cx = Math.min(HW - 1, hx | 0), cy = Math.min(HH - 1, hy | 0), x0 = Math.max(0, cx - ax), x1 = Math.min(HW - 1, cx + ax), y0 = Math.max(0, cy - ay), y1 = Math.min(HH - 1, cy + ay);
        let r = 0, g = 0, b = 0, a = 0, gr = 0, cnt = 0;
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const o = (y * HW + x) * 4, al = D[o + 3]; r += D[o] * al; g += D[o + 1] * al; b += D[o + 2] * al; a += al; gr += GG[y * HW + x]; cnt++;
        }
        sGr = gr / cnt; sA = a / (255 * cnt);
        if (a < 1e-3) { sR = sG = sB = 0; return; }
        sR = r / a; sG = g / a; sB = b / a;
      }
    }
    // pass 1: base hex grid
    const bU = [], bV = [], bR = [], bG = [], bB = [], bA = [], bGr = [], bCore = [];
    for (let row = 0, v = 0; v < ph; row++, v = row * rowStep) {
      if ((row & 15) === 0) yield 0;
      for (let u = (row & 1) ? sp / 2 : 0, col = 0; u < pw; u += sp, col++) {
        sample(u / pxX, v / pxY, cAx, cAy);
        if (sA < 0.04) continue;
        bU.push(u); bV.push(v); bR.push(sR); bG.push(sG); bB.push(sB); bA.push(sA); bGr.push(sGr); bCore.push((row % 2 === 0 && col % 3 === 0 && sA > 0.8) ? 1 : 0);
      }
    }
    const gs = []; for (let i = 0; i < bU.length; i++) if (bA[i] > 0.9) gs.push(bGr[i]);
    const gThr = Math.max(pct(gs, 0.82), 8);
    // pass 2: detail cells get a 4x denser lattice
    const U = [], V = [], SG = [], R = [], G = [], B = [], A = [], C = [];
    const push = (u, v, r, g, b, a, sig, core) => { U.push(u); V.push(v); R.push(r); G.push(g); B.push(b); A.push(a); SG.push(sig); C.push(core); };
    for (let i = 0; i < bU.length; i++) {
      if ((i & 8191) === 0) yield 0;
      const u = bU[i], v = bV[i], detail = bGr[i] >= gThr || bA[i] < 0.96;
      push(u, v, bR[i], bG[i], bB[i], bA[i], (detail ? 0.34 : 0.5) * sp, bCore[i]);
      if (detail) {
        const ex = [u + sp / 2, v, u + sp / 4, v + rowStep / 2, u + 3 * sp / 4, v + rowStep / 2];
        for (let k = 0; k < 6; k += 2) {
          const eu = ex[k], ev = ex[k + 1]; if (eu >= pw || ev >= ph) continue;
          sample(eu / pxX, ev / pxY, hAx, hAy); if (sA < 0.04) continue;
          push(eu, ev, sR, sG, sB, sA, 0.34 * sp, 0);
        }
      }
    }
    yield 0;
    const n = U.length, ordU = new Uint32Array(n); for (let i = 0; i < n; i++) ordU[i] = i;
    ordU.sort((a, b) => U[a] - U[b]);                 // left to right: same order the launch rows used before
    const fl = new Uint8Array(n); let nfl = 0;
    for (let k = 0; k < n; k++) { const i = ordU[k]; if (C[i] || k % 5 === 0) { fl[i] = 1; nfl++; } }
    const ordV = new Uint32Array(n); for (let i = 0; i < n; i++) ordV[i] = i;
    ordV.sort((a, b) => V[a] - V[b]);                 // top to bottom: lets the photographic layer visit only the drones touching a band
    const all = { n, u: Float32Array.from(U), v: Float32Array.from(V), sig: Float32Array.from(SG), r: Float32Array.from(R), g: Float32Array.from(G), b: Float32Array.from(B), am: new Float32Array(n), ordV };
    for (let i = 0; i < n; i++) all.am[i] = A[i] * fadeAt(m, V[i] / scale);
    sess.all = all;
    const out = { nAll: n, n: nfl, u: new Float32Array(nfl), v: new Float32Array(nfl), r: new Uint8Array(nfl), g: new Uint8Array(nfl), b: new Uint8Array(nfl), af: new Float32Array(nfl), core: new Uint8Array(nfl) };
    for (let k = 0, j = 0; k < n; k++) {
      const i = ordU[k]; if (!fl[i]) continue;
      const a = A[i], fa = fadeAt(m, V[i] / scale);
      out.u[j] = U[i]; out.v[j] = V[i]; out.r[j] = R[i]; out.g[j] = G[i]; out.b[j] = B[i]; out.af[j] = fa * (a > 0.5 ? 1 : a * 2); out.core[j] = C[i]; j++;
    }
    return out;
  }

  // ---------- the photographic layer ----------
  // 1. every drone is splatted (gaussian sized to its own spacing, weight-normalised) = the drone-formed picture;
  // 2. the same area of the source photograph is resampled to device pixels; whatever detail is finer than the drone
  //    spacing (skin texture, hair strands, piping, lashes) is the photo minus its own blur, and is added back.
  // Processed in horizontal bands (with a halo) so memory stays a few MB however large the portrait is.
  function* cacheGen(sess, p) {
    const hi = sess.hi, m = sess.m, all = sess.all, AW = m.w, AH = m.h, scale = p.scale, CS = p.CS, cw = p.cw, ch = p.ch, sp = p.sp, hairM = p.hairM, yLo = p.yLo, yHi = p.yHi;
    const cvS = mkCanvas(cw, ch), gS = cvS.getContext('2d');
    const cvH = mkCanvas(cw, Math.max(1, yHi - yLo + 1)), gH = cvH.getContext('2d');
    const rad = Math.max(1, Math.round(0.6 * sp * CS)), maxSig = 0.5 * sp * CS, spl = Math.ceil(2.5 * Math.max(0.6, maxSig)), halo = Math.max(spl, rad) + 2;
    const BAND = clamp(Math.floor(0.7e6 / cw) - 2 * halo, 48, 512), bandMax = BAND + 2 * halo, kyH = hi.h / ch, ord = all.ordV;
    const accR = new Float32Array(cw * bandMax), accG = new Float32Array(cw * bandMax), accB = new Float32Array(cw * bandMax), accA = new Float32Array(cw * bandMax);
    const hairAt = (x, y) => {
      const fx = clamp((x + .5) / CS / scale - .5, 0, AW - 1.001), fy = clamp((y + .5) / CS / scale - .5, 0, AH - 1.001), x0 = fx | 0, y0 = fy | 0, wx = fx - x0, wy = fy - y0;
      return (hairM[y0 * AW + x0] * (1 - wx) + hairM[y0 * AW + x0 + 1] * wx) * (1 - wy) + (hairM[(y0 + 1) * AW + x0] * (1 - wx) + hairM[(y0 + 1) * AW + x0 + 1] * wx) * wy; };
    let first = 0;
    for (let y0 = 0; y0 < ch; y0 += BAND) {
      const y1 = Math.min(ch, y0 + BAND), ey0 = Math.max(0, y0 - halo), ey1 = Math.min(ch, y1 + halo), bh = ey1 - ey0, nb = cw * bh;
      accR.fill(0, 0, nb); accG.fill(0, 0, nb); accB.fill(0, 0, nb); accA.fill(0, 0, nb);
      // 1. drone reconstruction (drones are sorted by v, so only the ones touching this band are visited)
      const vmin = (ey0 - spl) / CS, vmax = (ey1 + spl) / CS;
      while (first > 0 && all.v[ord[first - 1]] >= vmin) first--;
      while (first < all.n && all.v[ord[first]] < vmin) first++;
      for (let k = first; k < all.n && all.v[ord[k]] <= vmax; k++) {
        const i = ord[k], sg = Math.max(0.6, all.sig[i] * CS), cx = all.u[i] * CS, cy = all.v[i] * CS - ey0, rr = Math.ceil(2.5 * sg), inv = 1 / (sg * sg), r0 = all.r[i], g0 = all.g[i], b0 = all.b[i];
        const x0 = Math.max(0, Math.floor(cx - rr)), x1 = Math.min(cw - 1, Math.ceil(cx + rr)), yy0 = Math.max(0, Math.floor(cy - rr)), yy1 = Math.min(bh - 1, Math.ceil(cy + rr));
        for (let y = yy0; y <= yy1; y++) { const dy = y + .5 - cy, row = y * cw;
          for (let x = x0; x <= x1; x++) {
            const dx = x + .5 - cx, q = (dx * dx + dy * dy) * inv; if (q >= 6.25) continue;
            const w = EXP_LUT[(q * (LUT_N / 6.25)) | 0], j = row + x;
            accR[j] += w * r0; accG[j] += w * g0; accB[j] += w * b0; accA[j] += w;
          } }
      }
      yield 0;
      // 2. this band of the photograph resampled to device pixels (area-correct; sub-pixel aligned via the fractional destination rect)
      const hy0 = Math.max(0, Math.floor(ey0 * kyH)), hy1 = Math.min(hi.h, Math.ceil(ey1 * kyH)), hr = Math.max(1, hy1 - hy0);
      const srcCv = mkCanvas(hi.w, hr); srcCv.getContext('2d').putImageData(new ImageData(hi.d.subarray(hy0 * hi.w * 4, (hy0 + hr) * hi.w * 4), hi.w, hr), 0, 0);
      const dstCv = mkCanvas(cw, bh), dg = dstCv.getContext('2d', { willReadFrequently: true }); dg.imageSmoothingEnabled = true; dg.imageSmoothingQuality = 'high';
      dg.drawImage(srcCv, 0, 0, hi.w, hr, 0, hy0 / kyH - ey0, cw, hr / kyH);
      const Pd = dg.getImageData(0, 0, cw, bh).data; srcCv.width = srcCv.height = 0; dstCv.width = dstCv.height = 0;
      yield 0;
      const pr = new Float32Array(nb), pg = new Float32Array(nb), pb = new Float32Array(nb), pa = new Float32Array(nb);
      for (let i = 0; i < nb; i++) { const a = Pd[i * 4 + 3] / 255; pa[i] = a; pr[i] = Pd[i * 4] * a; pg[i] = Pd[i * 4 + 1] * a; pb[i] = Pd[i * 4 + 2] * a; }
      const br = boxBlurF(pr, cw, bh, rad); yield 0; const bg = boxBlurF(pg, cw, bh, rad); yield 0; const bb = boxBlurF(pb, cw, bh, rad); yield 0; const ba = boxBlurF(pa, cw, bh, rad); yield 0;
      // 3. compose: drone colour + restored fine detail, then split into static / hair layers
      const sImg = new ImageData(cw, y1 - y0), SD = sImg.data;
      const hy1c = Math.min(y1 - 1, yHi), hyS = Math.max(y0, yLo), hImg = hyS <= hy1c ? new ImageData(cw, hy1c - hyS + 1) : null, HD = hImg ? hImg.data : null;
      for (let y = y0; y < y1; y++) {
        const fade = fadeAt(m, y / CS / scale), inHair = y >= yLo && y <= yHi;
        for (let x = 0; x < cw; x++) {
          const i = (y - ey0) * cw + x, a = pa[i]; if (a < 0.004) continue;
          let r = pr[i] / a, g = pg[i] / a, b = pb[i] / a;                                   // the photo colour
          const wA = accA[i], bA = ba[i];
          if (wA > 0.05 && bA > 0.02) { r = accR[i] / wA + (r - br[i] / bA); g = accG[i] / wA + (g - bg[i] / bA); b = accB[i] / wA + (b - bb[i] / bA); }   // drone colour + (photo - its own blur)
          r = clamp(r, 0, 255); g = clamp(g, 0, 255); b = clamp(b, 0, 255);
          const al = a * fade * 255, hm = inHair ? hairAt(x, y) : 0, o = ((y - y0) * cw + x) * 4;
          SD[o] = r; SD[o + 1] = g; SD[o + 2] = b; SD[o + 3] = al * (1 - hm);
          if (hm > 0.004) { const o2 = ((y - hyS) * cw + x) * 4; HD[o2] = r; HD[o2 + 1] = g; HD[o2 + 2] = b; HD[o2 + 3] = al * hm; }
        }
      }
      gS.putImageData(sImg, 0, y0); if (hImg) gH.putImageData(hImg, 0, hyS - yLo);
      yield 0;
    }
    return { st: finish(cvS), hair: finish(cvH) };
  }

  // ---------- session API (the thing the Worker / the main-thread fallback talk to) ----------
  function session() { return { hi: null, m: null, all: null }; }
  function* loadGen(sess, source, perf) {
    sess.hi = null; sess.all = null; sess.m = null;
    const m = readPhoto(source); yield 0;
    sess.m = m; sess.hi = yield* buildHiResGen(source, m, perf);
    return m;
  }
  return { session, loadGen, samplesGen, cacheGen, IN_WORKER };
}

const rgbs = c => 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')';
const toWhite = c => rgbs(c.map(v => v + (255 - v) * 0.7));
// flight colour: drones are lit LEDs while they travel, so lift the true colour to full brightness (the held portrait uses the true colour)
function flightCol(c) { const mx = Math.max(c[0], c[1], c[2], 70), k = 232 / mx; return [Math.min(255, c[0] * k + 12), Math.min(255, c[1] * k + 12), Math.min(255, c[2] * k + 12)]; }

// ======================================================================
// 1. SCENE: skyline (pre-rendered once)
// ======================================================================
function makeSkyline() {
  skyCv = document.createElement('canvas'); skyCv.width = Math.round(W * DPR); skyCv.height = Math.round(H * DPR);
  const c = skyCv.getContext('2d'); c.scale(DPR, DPR);
  const base = horizon;
  const gl = c.createLinearGradient(0, H * 0.8, 0, base);        // faint city glow behind the buildings
  gl.addColorStop(0, 'rgba(70,35,90,0)'); gl.addColorStop(1, 'rgba(90,45,80,0.45)');
  c.fillStyle = gl; c.fillRect(0, H * 0.8, W, base - H * 0.8);
  const k = clamp(W / 1100, 0.45, 1);
  for (let x = 0; x < W;) {
    const bw = (18 + Math.random() * 55) * k, r = Math.random(), bh = H * (0.03 + r * r * (W > H ? 0.10 : 0.07)), top = base - bh;
    c.fillStyle = '#030306'; c.fillRect(x, top, bw, bh);
    if (Math.random() < 0.12) c.fillRect(x + bw / 2 - 1, top - H * 0.025, 2, H * 0.025);   // antenna
    for (let wy = top + 3; wy < base - 4; wy += 7) for (let wx = x + 3; wx < x + bw - 3; wx += 6)
      if (Math.random() < 0.06) { c.fillStyle = 'rgba(255,' + (190 + Math.random() * 50 | 0) + ',120,' + (0.25 + Math.random() * 0.35).toFixed(2) + ')'; c.fillRect(wx, wy, 2, 2); }
    x += bw;
  }
  c.fillStyle = '#000'; c.fillRect(0, base, W, H - base);       // solid black below the base line
}

// ======================================================================
// 3 + 4. LAYOUT, DRONES AND THE PHOTOGRAPHIC LAYER (pixel work is requested from the engine; results arrive asynchronously)
// ======================================================================
let cacheCv = null;                       // pre-rendered photographic portrait (static layer); the hair is a separate layer so it can sway
let hairCv = null, hairAmp = null, hairY0 = 0, hairStrip = 2, cacheCS = 1;
let nameDrones = [];                      // the name's drones (always drawn, also while the portrait is held)
let buildToken = 0;                       // bumped by every build(): late results of an older layout are discarded
let samplesStore = null, cacheStore = null;   // last results, reused when only the name / nothing about the layout changed
const disposeStores = () => { samplesStore = null; if (cacheStore) { freeImg(cacheStore.st); freeImg(cacheStore.hair); cacheStore = null; } cacheCv = null; hairCv = null; };

function makeDrones() {
  const m = model, AW = m.w, AH = m.h, f = m.face;
  // ---- fit the WHOLE analysed frame into the display area (contain): one uniform scale, aspect ratio untouched ----
  const textH = nameStr ? Math.min(H * 0.06, W * 0.1) : 0, gap = nameStr ? H * 0.02 : 0;
  const room = horizon - H * (W > H ? 0.14 : 0.11);
  const scale = Math.min(W * 0.9 / AW, (room - textH - gap - H * 0.065) / AH);   // leave the hover margin so the name clears the skyline
  const pw = AW * scale, ph = AH * scale, spare = room - ph - gap - textH;
  let top = W > H ? spare - H * 0.04 : spare * 0.45; top = Math.max(top, H * 0.025);
  const left = (W - pw) / 2, blockH = ph + gap + textH, headTop = m.top, headBot = f.cy + f.h * 0.5;

  // ---- drone density: budget by device, then spacing from the subject's on-screen area ----
  let area = 0; for (let i = 0; i < AW * AH; i++) if (m.bust[i]) area++;
  area *= scale * scale;
  sp = clamp(Math.sqrt(area / (0.866 * (PERF.maxDrones / 1.55))), 1.35, 4.5);   // 1.55 = average extra density from the detail pass
  dotR = clamp(Math.min(W, H) / 520, 1.4, 2.2);                                  // size of a drone while it flies

  L = { left, top, pw, ph, blockH, scale, gcx: W / 2, gcy: top + blockH * 0.47, gR: 0.4 * Math.min(pw, blockH),
        pivX: left + f.cx * scale, pivY: top + (f.cy + f.h / 2) * scale,
        face: { x: left + f.cx * scale, y: top + f.cy * scale, rx: f.rx * scale * 1.15, ry: f.ry * scale * 1.15 },
        box: { x0: left, y0: top, x1: left + pw, y1: top + blockH }, ptop: top + headTop * scale, pbot: top + headBot * scale };
  setupHairMask(m, scale);

  // ---- the name in single-stroke drone letters (never a filled font sampled on a grid) ----
  const names = [];
  if (nameStr) {
    const chars = Array.from(nameStr), nCh = chars.length;
    let u1 = textH / 6; u1 = Math.min(u1, 0.82 * W / (nCh * 4 + (nCh - 1) * 1.6));
    const tw = (nCh * 4 + (nCh - 1) * 1.6) * u1, x0 = (W - tw) / 2, y0 = top + ph + gap + (textH - 6 * u1) / 2, step = 0.78 * u1, pts = [];
    chars.forEach((ch, ci) => {
      const g = FONT[ch]; if (!g) return; const ox = x0 + ci * 5.6 * u1;
      for (const line of g) {
        if (line.length === 1 || (line[0][0] === line[1][0] && line[0][1] === line[1][1] && line.length === 2)) { pts.push([ox + line[0][0] * u1, y0 + line[0][1] * u1]); continue; }
        let carry = 0;
        for (let s = 0; s < line.length - 1; s++) {
          const ax = line[s][0] * u1, ay = line[s][1] * u1, bx = line[s+1][0] * u1, by = line[s+1][1] * u1, len = Math.hypot(bx - ax, by - ay);
          for (let dd = carry; dd <= len; dd += step) { const t = len ? dd / len : 0; pts.push([ox + ax + (bx - ax) * t, y0 + ay + (by - ay) * t]); carry = dd + step - len; }
          if (carry < 0 || carry >= step) carry = 0;
        }
        const e = line[line.length - 1]; pts.push([ox + e[0] * u1, y0 + e[1] * u1]);
      }
    });
    const kept = []; for (const p of pts) if (!kept.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.7 * step)) kept.push(p);
    for (const p of kept) { const fc = [255, 196, 140]; names.push({ tx: p[0], ty: p[1], fc, a: 1, core: 1, name: true, fl: true, cs: rgbs(fc), cs2: toWhite(fc) }); }
  }

  // ---- adaptive sampling happens in the engine; reuse the last result if the layout did not change (e.g. a new name) ----
  const key = [m, pw.toFixed(1), ph.toFixed(1), sp.toFixed(3)].map(String).join('|'), tok = buildToken, params = { scale, pw, ph, sp };
  const same = samplesStore && samplesStore.model === m && samplesStore.key === key;
  if (!same) { samplesStore = null; if (cacheStore && cacheStore.skey !== key) { freeImg(cacheStore.st); freeImg(cacheStore.hair); cacheStore = null; cacheCv = null; hairCv = null; } }
  const finish = res => {
    if (tok !== buildToken) return;
    samplesStore = { model: m, key, res };
    assembleDrones(res, names, left, top);
    requestPhotoLayer(tok, key, params);
  };
  if (same) finish(samplesStore.res);
  else engine.samples(params).then(res => { if (res) finish(res); }).catch(e => console.warn('Could not sample the portrait:', e));
}

// turns the engine's arrays into the animated drones (lead drones + a sparse fill) and gives them launch / globe positions
function assembleDrones(res, names, left, top) {
  const out = [];
  for (let i = 0; i < res.n; i++) {
    const fc = flightCol([res.r[i], res.g[i], res.b[i]]), d = { tx: left + res.u[i], ty: top + res.v[i], fc, a: res.af[i], core: res.core[i], name: false, fl: true };
    if (d.core) { d.cs = rgbs(fc); d.cs2 = toWhite(fc); }
    out.push(d);
  }
  for (const d of names) out.push(d);
  const N = out.length; out.sort((a, b) => a.tx - b.tx);
  const cols = Math.ceil(N / 10);
  out.forEach((d, k) => { d.lx = W * 0.06 + Math.floor(k / 10) / cols * W * 0.88; d.ly = H * 0.975 + (k % 10) * H * 0.0016; d.d = Math.random() * 0.22; });
  // globe: Fibonacci sphere; give each drone the sphere point at the same place in the picture
  const sph = []; for (let i = 0; i < N; i++) { const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), ph2 = i * 2.399963229728653; sph.push({ x: r * Math.cos(ph2), y, z: r * Math.sin(ph2) }); }
  const byY = out.slice().sort((a, b) => a.ty - b.ty), bands = Math.max(1, Math.round(Math.sqrt(N) / 1.4));
  for (let b = 0; b < bands; b++) {
    const i0 = Math.floor(b * N / bands), i1 = Math.floor((b + 1) * N / bands);
    const ds = byY.slice(i0, i1).sort((a, b2) => a.tx - b2.tx), ss = sph.slice(i0, i1).sort((a, b2) => a.x - b2.x);
    ds.forEach((d, k) => { d.gx = ss[k].x; d.gy = ss[k].y; d.gz = ss[k].z; });
  }
  drones = out; nameDrones = names;
}

// ---------- hair-sway mask (the eyes and the rest of the face are never touched: they come straight from the photograph) ----------
let hairSw = null, hairM = null;
function setupHairMask(m, scale) {
  const AW = m.w, AH = m.h, f = m.face, headTop = m.top, headBot = f.cy + f.h * 0.5;
  hairSw = new Float32Array(AW * AH); const hm0 = new Float32Array(AW * AH);
  for (let y = Math.max(0, Math.floor(headTop - 2)); y <= Math.min(AH - 1, Math.floor(f.cy + f.h * 0.6)); y++) for (let x = 0; x < AW; x++) {
    const i = y * AW + x; if (m.skin[i]) continue;
    if ((.299 * m.R[i] + .587 * m.G[i] + .114 * m.B[i]) >= 150 && m.L[i] > 0.45) continue;
    const wy = clamp((y - headTop) / Math.max(1, headBot - headTop), 0, 1), e = Math.hypot((x - f.cx) / f.rx, (y - f.cy) / f.ry), sw = wy * sm3(1, 1.5, e) * (1 - sm3(1.9, 2.5, e)) * (1 - sm3(f.cy + 0.1 * f.h, f.cy + 0.5 * f.h, y));   // fades out well before the neck / collar
    hairSw[i] = sw; hm0[i] = sm3(0.03, 0.12, sw);
  }
  hairM = blurPlane(hm0, AW, AH);
}
function blurPlane(a, w, h) {            // 3x3 mean of a small float plane
  const o = new Float32Array(a.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += a[clamp(y + j, 0, h - 1) * w + clamp(x + i, 0, w - 1)];
    o[y * w + x] = s / 9;
  }
  return o;
}

// the photographic layer is rendered by the engine at the real device density; here we only ask for it and keep the result
function requestPhotoLayer(tok, skey, params) {
  const m = model, AH = m.h, AW = m.w, scale = L.scale;
  let CS = Math.min(DPR, 3); while (CS > 1 && L.pw * CS * L.ph * CS > PERF.cachePx) CS -= 0.25;
  const cw = Math.ceil(L.pw * CS), ch = Math.ceil(L.ph * CS), key = skey + '|' + CS + '|' + cw + 'x' + ch;
  const yLo = Math.max(0, Math.floor((m.top - 4) * scale * CS)), yHi = Math.min(ch - 1, Math.ceil(m.face.cy * scale * CS + m.face.h * 0.7 * scale * CS));
  // per-strip sway amplitude from the analysis-resolution weights
  const hs = hairStrip, nS = Math.ceil((yHi - yLo + 1) / CS / hs), amp = new Float32Array(nS);
  for (let k = 0; k < nS; k++) {
    const ya = clamp(Math.round(((yLo / CS) + k * hs) / scale), 0, AH - 1), yb = clamp(Math.round(((yLo / CS) + (k + 1) * hs) / scale), ya + 1, AH); let s = 0, c2 = 0;
    for (let y = ya; y < yb; y++) for (let x = 0; x < AW; x++) { const w = hairSw[y * AW + x]; if (w > 0.03) { s += w; c2++; } }
    amp[k] = c2 ? s / c2 : 0;
  }
  const apply = st => { cacheCV_set(st.st, st.hair, st.amp, st.y0, st.CS); };
  if (cacheStore && cacheStore.key === key) { apply(cacheStore); return; }
  const hm = hairM.slice();            // the worker takes ownership of this copy
  engine.cache({ scale, CS, cw, ch, sp, pw: L.pw, ph: L.ph, yLo, yHi, hairM: hm }).then(res => {
    if (!res) return;
    if (tok !== buildToken) { freeImg(res.st); freeImg(res.hair); return; }
    if (cacheStore) { freeImg(cacheStore.st); freeImg(cacheStore.hair); }
    cacheStore = { key, skey, st: res.st, hair: res.hair, amp, y0: yLo / CS, CS };
    apply(cacheStore);
  }).catch(e => console.warn('Could not build the portrait layer:', e));
}
function cacheCV_set(st, hair, amp, y0, CS) { hairCv = hair; hairAmp = amp; hairY0 = y0; cacheCS = CS; cacheCv = st; }

// ======================================================================
// 5. THE SHOW (27 s loop)
// ======================================================================
const rotAt = t => 2 * Math.PI * (sstep((t - 1.5) / 6.5) + sstep((t - 19.6) / 6.5));
const Q = (t, t0, t1, d) => sstep(((t - t0) / (t1 - t0) - d) / (1 - d));
const G = { x: 0, y: 0, b: 1 }, P = { x: 0, y: 0 };

let rotKey = NaN, rotCa = 1, rotSa = 0;
function globePt(d, rot) {             // spin about the vertical axis, with perspective
  if (rot !== rotKey) { rotKey = rot; rotCa = Math.cos(rot); rotSa = Math.sin(rot); }   // cos/sin once per frame, not per drone
  const ca = rotCa, sa = rotSa, x = d.gx * ca + d.gz * sa, z = -d.gx * sa + d.gz * ca, p = 1 / (1.6 - z * 0.5);
  G.x = L.gcx + x * L.gR * 1.25 * p; G.y = L.gcy + d.gy * L.gR * 1.25 * p; G.b = 0.35 + 0.65 * (z + 1) / 2;
}
function portraitPt(d, t) {            // portrait target + breathing + hair sway
  let x = d.tx, y = d.ty;
  if (!d.name) {
    const s = 1 + 0.007 * Math.sin(2 * Math.PI * t / 4.8);
    x = L.pivX + (x - L.pivX) * s; y = L.pivY + (y - L.pivY) * s - 0.003 * L.ph;
    if (d.sw) { const w = d.sw;
      x += w * (3.4 * Math.sin(1.1 * t - d.ty * 0.011) + Math.sin(2.3 * t + d.ty * 0.03)) + w * d.side * 1.1 * Math.sin(0.55 * t - d.ty * 0.0055);
      y += w * 0.6 * Math.sin(1.1 * t - d.ty * 0.011 + 1.3); }
  }
  P.x = x; P.y = y;
}

// ---- live layer: soft discs composited "over" into an RGB buffer, then added to the scene ----
// (used for the flying non-lead drones; the still portrait comes from cacheCv)
let LS = 1, BW = 0, BH = 0, liveCv = null, liveCx = null, liveImg = null, liveBuf = null, maskCv = null, maskCx = null, maskImg = null, maskBuf = null;
let useMask = false;
let dx0 = 0, dy0 = 0, dx1 = -1, dy1 = -1, px0 = 0, py0 = 0, px1 = -1, py1 = -1;   // dirty rect (this frame / last frame), buffer px
function initLive() {
  LS = Math.min(DPR, 1.25); BW = Math.max(1, Math.ceil(W * LS)); BH = Math.max(1, Math.ceil(H * LS));
  liveCv = mkCanvas(BW, BH); liveCx = liveCv.getContext('2d'); liveImg = liveCx.createImageData(BW, BH); liveBuf = liveImg.data;
  maskCv = mkCanvas(BW, BH); maskCx = maskCv.getContext('2d'); maskImg = maskCx.createImageData(BW, BH); maskBuf = maskImg.data;
  for (let i = 3; i < liveBuf.length; i += 4) liveBuf[i] = 255;
  dx0 = dy0 = 1e9; dx1 = dy1 = -1; px0 = 0; py0 = 0; px1 = -1; py1 = -1;
}
function stamp(cx, cy, r, cr, cg, cb, a) {     // soft disc, centre in css px
  cx *= LS; cy *= LS; r *= LS; if (a <= 0.004) return;
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(BW - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(BH - 1, Math.ceil(cy + r));
  if (x1 < x0 || y1 < y0) return;
  if (x0 < dx0) dx0 = x0; if (y0 < dy0) dy0 = y0; if (x1 > dx1) dx1 = x1; if (y1 > dy1) dy1 = y1;
  const inv = 1 / (r * r);
  for (let y = y0; y <= y1; y++) { const dy = y + .5 - cy, base = y * BW;
    for (let x = x0; x <= x1; x++) {
      const dx = x + .5 - cx, q = (dx * dx + dy * dy) * inv; if (q >= 1) continue;
      const aw = a * (q < 0.36 ? 1 : (1 - q) * 1.5625), i = (base + x) * 4, ia = 1 - aw;
      liveBuf[i] = cr * aw + liveBuf[i] * ia; liveBuf[i + 1] = cg * aw + liveBuf[i + 1] * ia; liveBuf[i + 2] = cb * aw + liveBuf[i + 2] * ia; maskBuf[i + 3] = 255 * aw + maskBuf[i + 3] * ia;
    } }
}
function clearLive() {
  if (px1 >= px0) for (let y = py0; y <= py1; y++) { let i = (y * BW + px0) * 4; for (let x = px0; x <= px1; x++, i += 4) { liveBuf[i] = 0; liveBuf[i + 1] = 0; liveBuf[i + 2] = 0; maskBuf[i + 3] = 0; } }
  dx0 = dy0 = 1e9; dx1 = dy1 = -1;
}
function flushLive(c) {
  const ux0 = Math.min(dx0, px0 <= px1 ? px0 : 1e9), uy0 = Math.min(dy0, py0 <= py1 ? py0 : 1e9), ux1 = Math.max(dx1, px1), uy1 = Math.max(dy1, py1);
  if (ux1 < ux0 || uy1 < uy0) { px0 = py0 = 0; px1 = py1 = -1; return; }
  liveCx.putImageData(liveImg, 0, 0, ux0, uy0, ux1 - ux0 + 1, uy1 - uy0 + 1); if (useMask) maskCx.putImageData(maskImg, 0, 0, ux0, uy0, ux1 - ux0 + 1, uy1 - uy0 + 1);
  if (dx1 >= dx0) {   // "over": darken what is underneath by the coverage, then add the premultiplied colour
    const w = dx1 - dx0 + 1, h = dy1 - dy0 + 1;
    if (useMask) c.drawImage(maskCv, dx0, dy0, w, h, dx0 / LS, dy0 / LS, w / LS, h / LS);
    c.save(); c.globalCompositeOperation = 'lighter'; c.drawImage(liveCv, dx0, dy0, w, h, dx0 / LS, dy0 / LS, w / LS, h / LS); c.restore();
  }
  px0 = dx0; py0 = dy0; px1 = dx1; py1 = dy1;
}

let arcD = null, arcX = null, arcY = null, arcA = null;
function drawDrones(c, t) {
  if (!drones.length) return;
  if (!arcD || arcD.length < drones.length) { arcD = new Array(drones.length); arcX = new Float32Array(drones.length); arcY = new Float32Array(drones.length); arcA = new Float32Array(drones.length); }
  const rot = rotAt(t), fade = 1 - sm3(26, 27, t), R = dotR, R2 = R * 0.58;
  const ca = cacheCv ? sm3(7.0, 8.4, t) * (1 - sm3(19.3, 20.6, t)) : 0;   // how much of the portrait is shown by the cached photographic layer
  const lf = (1 - ca) * (1 - ca);                                            // flying drones melt away faster than the photograph resolves (no screen-door overlay)
  const rs = Math.max(0.9, sp * 0.55);                                       // radius of the faint extra drones in flight
  clearLive(); useMask = ca > 0.003;
  let na = 0;
  const list = ca >= 0.999 ? nameDrones : drones;       // portrait fully formed: only the name is still made of drones
  for (let i = 0; i < list.length; i++) {
    const d = list[i]; let x, y, A;
    if (t < 1.2) { x = d.lx; y = d.ly; A = 0.5 * sstep((t - d.d * 2.5) / 0.5); }
    else if (t < 4) { const q = Q(t, 1.2, 4, d.d); globePt(d, rot); x = lerp(d.lx, G.x, q); y = lerp(d.ly, G.y, q); A = lerp(0.5, G.b, q); }
    else if (t < 4.8) { globePt(d, rot); x = G.x; y = G.y; A = G.b; }
    else if (t < 8.3) { const q = Q(t, 4.8, 8.3, d.d); globePt(d, rot); const gx = G.x, gy = G.y, gb = G.b; portraitPt(d, t); x = lerp(gx, P.x, q); y = lerp(gy, P.y, q); A = lerp(gb, d.a, q); }
    else if (t < 19.3) { portraitPt(d, t); x = P.x; y = P.y; A = d.a; }
    else if (t < 22.8) { const q = Q(t, 19.3, 22.8, d.d); globePt(d, rot); portraitPt(d, t); x = lerp(P.x, G.x, q); y = lerp(P.y, G.y, q); A = lerp(d.a, G.b, q); }
    else if (t < 26.2) { const q = Q(t, 22.8, 26.2, d.d); globePt(d, rot); x = lerp(G.x, d.lx, q); y = lerp(G.y, d.ly, q); A = lerp(G.b, 0.5, q); }
    else { x = d.lx; y = d.ly; A = 0.5; }
    A *= fade; if (A < 0.01) continue;
    if (d.name) { arcD[na] = d; arcX[na] = x; arcY[na] = y; arcA[na] = A; na++; continue; }
    if (lf < 0.01) continue;
    if (d.core) { arcD[na] = d; arcX[na] = x; arcY[na] = y; arcA[na] = A * lf; na++; }
    else stamp(x, y, rs, d.fc[0], d.fc[1], d.fc[2], A * 0.5 * lf);
  }
  if (ca > 0.003) {                                  // the photographic portrait, with the same breathing as the drones
    const s = 1 + 0.007 * Math.sin(2 * Math.PI * t / 4.8), al = ca * fade;
    c.save(); c.globalAlpha = al; c.translate(L.pivX, L.pivY - 0.003 * L.ph); c.scale(s, s); c.translate(-L.pivX, -L.pivY);
    c.drawImage(cacheCv, L.left, L.top, L.pw, L.ph);
    if (hairCv) {                                    // hair: the photographed hair is swayed in thin strips (same motion as before)
      const hs = hairStrip, cs = cacheCS, n = hairAmp.length, sh = hairCv.height;
      for (let k = 0; k < n; k++) {
        const w = hairAmp[k]; if (w < 0.005) continue;
        const v0 = hairY0 + k * hs, ty = L.top + v0 + hs / 2, off = w * (3.4 * Math.sin(1.1 * t - ty * 0.011) + Math.sin(2.3 * t + ty * 0.03));
        const sy = k * hs * cs, sH = Math.min(hs * cs + 1, sh - sy); if (sH <= 0) break;
        c.drawImage(hairCv, 0, sy, hairCv.width, sH, L.left + off, L.top + v0, L.pw, sH / cs);
      }
    }
    c.restore();
  }
  flushLive(c);
  for (let k = 0; k < na; k++) {                      // lead drones and the name: solid dots with a brighter centre
    const d = arcD[k]; c.globalAlpha = arcA[k];
    c.fillStyle = d.cs; c.beginPath(); c.arc(arcX[k], arcY[k], R, 0, 6.2832); c.fill();
    c.fillStyle = d.cs2; c.beginPath(); c.arc(arcX[k], arcY[k], R2, 0, 6.2832); c.fill();
  }
  c.globalAlpha = 1;
}

// ======================================================================
// 6. FIREWORKS
// ======================================================================
const PAL = [[0, 30], [45, 55], [120, 160], [190, 210], [280, 320], [330, 350]];
const newFx = () => ({ rockets: [], sparks: [], flashes: [], next: 0.5 });
function inBox(x, y, pad) { const b = L.box; return b && x > b.x0 - pad && x < b.x1 + pad && y > b.y0 - pad && y < b.y1 + pad; }
function launchRocket(f) {
  let tx = 0, ty = 0; const pad = Math.min(W, H) * 0.1;
  for (let k = 0; k < 30; k++) { tx = rand(0.04, 0.96) * W; ty = rand(0.08, 0.8) * horizon; if (!inBox(tx, ty, pad)) break; }
  const r = { x0: tx + rand(-30, 30), y0: horizon, x1: tx, y1: ty, dur: rand(0.9, 1.5), age: 0 };
  f.rockets.push(r); audio.launch(r.x0, r.dur);
}
function burst(f, x, y, silent) {
  const n = Math.floor(rand(110, 190)), base = Math.min(W, H) * rand(0.2, 0.32), pal = PAL[Math.random() * PAL.length | 0], willowBurst = Math.random() < 0.18;
  for (let i = 0; i < n; i++) {
    const kind = Math.random(), ring = kind < 0.3, wil = !ring && kind < 0.48, a = Math.random() * 6.2832, sp0 = ring ? base : base * rand(0.2, 1);
    f.sparks.push({ x, y, vx: Math.cos(a) * sp0, vy: Math.sin(a) * sp0, life: 0, max: wil ? rand(2.6, 3.6) : rand(1.3, 2.2), drag: wil ? 1.6 : 1.1,
      col: wil ? 'rgb(255,200,120)' : 'hsl(' + rand(pal[0], pal[1]) + ',100%,64%)' });
  }
  f.flashes.push({ x, y, age: 0 });
  if (!silent) audio.burst(x, y, willowBurst);
}
function stepFx(f, dt, t, spawn) {
  if (spawn) {
    f.next -= dt;
    if (f.next <= 0) { const busy = t >= 6 && t <= 20; launchRocket(f); if (busy && Math.random() < 0.3) launchRocket(f); f.next = busy ? rand(0.3, 0.8) : rand(0.9, 2.2); }
  }
  for (let i = f.rockets.length - 1; i >= 0; i--) { const r = f.rockets[i]; r.age += dt; if (r.age >= r.dur) { burst(f, r.x1, r.y1, false); f.rockets.splice(i, 1); } }
  const g = H * 0.09;
  for (let i = f.sparks.length - 1; i >= 0; i--) { const s = f.sparks[i]; s.life += dt; if (s.life >= s.max) { f.sparks.splice(i, 1); continue; }
    const k = Math.exp(-s.drag * dt); s.vx *= k; s.vy = s.vy * k + g * dt; s.x += s.vx * dt; s.y += s.vy * dt; }
  for (let i = f.flashes.length - 1; i >= 0; i--) { f.flashes[i].age += dt; if (f.flashes[i].age > 0.6) f.flashes.splice(i, 1); }
}
function drawFx(c, f) {
  c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
  for (const fl of f.flashes) { const a = 0.22 * (1 - fl.age / 0.6), r = 0.32 * Math.min(W, H), gr = c.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, r);
    gr.addColorStop(0, 'rgba(255,230,200,' + a + ')'); gr.addColorStop(1, 'rgba(255,230,200,0)'); c.fillStyle = gr; c.fillRect(fl.x - r, fl.y - r, r * 2, r * 2); }
  c.lineWidth = 1.6; c.strokeStyle = 'rgba(255,220,180,0.8)'; c.globalAlpha = 1;
  for (const r of f.rockets) { const p = r.age / r.dur, e = 1 - (1 - p) * (1 - p), e2 = 1 - (1 - Math.max(0, p - 0.06)) * (1 - Math.max(0, p - 0.06));
    c.beginPath(); c.moveTo(lerp(r.x0, r.x1, e2), lerp(r.y0, r.y1, e2)); c.lineTo(lerp(r.x0, r.x1, e), lerp(r.y0, r.y1, e)); c.stroke(); }
  c.lineWidth = 1.8;
  for (const s of f.sparks) {
    if (L.face) { const a = (s.x - L.face.x) / L.face.rx, b = (s.y - L.face.y) / L.face.ry; if (a * a + b * b < 1) continue; }   // never on the face
    const u = s.life / s.max; let al = Math.pow(1 - u, 1.5); if (u > 0.6) al *= 0.6 + 0.4 * Math.sin(40 * s.life);
    c.globalAlpha = al; c.strokeStyle = s.col; c.beginPath(); c.moveTo(s.x - s.vx * 0.07, s.y - s.vy * 0.07); c.lineTo(s.x, s.y); c.stroke();
  }
  c.restore();
}

// ======================================================================
// 7. FIRECRACKER SOUND (synthesised live with Web Audio, no files)
// ======================================================================
const audio = {
  ac: null, on: false, master: null, buf: null,
  init() {
    if (this.ac) return true; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    const ac = this.ac = new AC(); this.master = ac.createGain(); this.master.gain.value = 0.7;
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 6;
    this.master.connect(comp); comp.connect(ac.destination);
    this.buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const dd = this.buf.getChannelData(0); for (let i = 0; i < dd.length; i++) dd[i] = Math.random() * 2 - 1;
    return true;
  },
  dest(x) { const ac = this.ac, g = ac.createGain();   // pan by x position
    if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = clamp(x / W * 2 - 1, -1, 1) * 0.8; g.connect(p); p.connect(this.master); } else g.connect(this.master); return g; },
  noise(dst, type, f0, f1, t0, dur, gain) {
    const ac = this.ac, s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = this.buf; fl.type = type; fl.frequency.setValueAtTime(f0, t0); fl.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(gain, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(fl); fl.connect(g); g.connect(dst); s.start(t0, Math.random() * Math.max(0, 1.9 - dur)); s.stop(t0 + dur + 0.02);
  },
  osc(dst, f0, f1, t0, dur, gain, fadeIn) {
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(fadeIn ? 0.0001 : gain, t0); if (fadeIn) g.gain.linearRampToValueAtTime(gain, t0 + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(dst); o.start(t0); o.stop(t0 + dur + 0.02);
  },
  launch(x, dur) {
    if (!this.on || !this.ac) return; const t0 = this.ac.currentTime, dst = this.dest(x);
    if (Math.random() < 0.55) { this.osc(dst, rand(700, 1000), rand(1800, 2700), t0, dur, 0.035, true); this.noise(dst, 'bandpass', 2500, 5000, t0, dur, 0.05); }
  },
  burst(x, y, willow) {
    if (!this.on || !this.ac) return; const far = 1 - clamp(y / horizon, 0, 1), vol = 1 - 0.5 * far, t0 = this.ac.currentTime + 0.04 + 0.18 * far, dst = this.dest(x);
    this.osc(dst, 95, 38, t0, 0.45, 0.8 * vol);                                     // thump
    this.noise(dst, 'lowpass', 1200, 160, t0, rand(1.2, 2), 0.5 * vol);              // rumble
    this.noise(dst, 'highpass', 1500, 1500, t0, 0.12, 0.55 * vol);                   // crack
    if (willow || Math.random() < 0.35) {                                            // crackle
      const cnt = Math.floor(rand(26, 56)), start = t0 + (willow ? 1.4 : 0.8);
      for (let i = 0; i < cnt; i++) this.noise(dst, 'highpass', 3000, 3000, start + Math.random() * 1.1, rand(0.012, 0.032), rand(0.1, 0.3) * vol);
    }
  },
  set(on) { this.on = on; localStorage.setItem('ds-sound', on ? '1' : '0'); if (on && this.ac && this.ac.state === 'suspended') this.ac.resume(); updateSoundIcon(); }
};
const SND_ON = 'M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z';
const SND_OFF = 'M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z';
function updateSoundIcon() { $('sndPath').setAttribute('d', audio.on ? SND_ON : SND_OFF); }
let wantSound = localStorage.getItem('ds-sound') === '1';   // browsers need a click before audio can start

// ======================================================================
// RENDER ONE FRAME (used live and for Save)
// ======================================================================
function render(c, t, f) {
  const g = c.createLinearGradient(0, 0, 0, horizon);          // night sky, repainted every frame (no trails)
  g.addColorStop(0, '#010207'); g.addColorStop(1, '#0a0b1a'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  drawFx(c, f);                                                // fireworks behind the drones
  drawDrones(c, t);
  c.drawImage(skyCv, 0, 0, W, H);                              // skyline on top of everything
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = FREEZE !== null ? FREEZE : ((now - tStart) / 1000) % LOOP;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  stepFx(fxLive, dt, t, true);
  render(ctx, t, fxLive);
  requestAnimationFrame(frame);
}

// ======================================================================
// BUILD / LOAD / UI
// ======================================================================
function build() {
  W = innerWidth; H = innerHeight; DPR = Math.min(3, window.devicePixelRatio || 1); while (DPR > 1 && W * H * DPR * DPR > 10.5e6) DPR = Math.max(1, DPR - 0.25);
  horizon = H * 0.965;                // (DPR: up to 3x; very large screens step down so the canvas stays under ~10 MP)
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  for (const c0 of [liveCv, maskCv, skyCv]) if (c0) c0.width = c0.height = 0;      // give the old backing stores back immediately
  buildToken++;                                                                      // results of an older layout are now ignored
  makeSkyline(); drones = []; nameDrones = []; L = {}; initLive();
  if (model) makeDrones(); else disposeStores();
  fxLive = newFx();
  maybeUpgrade();
}
// if the screen density / size grew a lot since the photo layer was made (monitor change, zoom), rebuild it from the original file
function maybeUpgrade() {
  if (!model || !model.blob || !model.hiInfo || upgrading) return;
  const hi = model.hiInfo, want = hiTarget(hi.srcW, hi.h / hi.w, perfNow());
  if (hi.w < 0.85 * want) { upgrading = true; startLoad(model.blob, true).then(() => { upgrading = false; }); }
}
let upgrading = false;
function busy(on, msg) { const b = $('busy'); if (!b) return; b.textContent = msg || 'Preparing your portrait…'; b.classList.toggle('show', on); }
let loadToken = 0;
// blob: an uploaded File or the embedded photo. No Base64 copy is ever made of an upload, and the decoded bitmap lives only in the engine.
async function startLoad(blob, silent) {
  const my = ++loadToken;
  if (!silent) busy(true);
  try {
    const m = await engine.load(blob, perfNow());
    if (my !== loadToken || !m) return;                       // a newer photo was chosen meanwhile
    m.blob = blob; disposeStores(); model = m; $('welcome').classList.remove('show'); build(); if (!silent) tStart = performance.now();
    busy(false);
  } catch (e) {
    if (my !== loadToken) return;
    console.warn('Could not read this photo:', e); if (!model) showWelcome();
    const heic = blob && (/hei[cf]/i.test(blob.type || '') || /\.hei[cf]$/i.test(blob.name || ''));
    busy(true, heic ? 'This browser cannot open HEIC photos. Use Safari, or export the photo as JPEG (iPhone: Settings > Camera > Formats > Most Compatible).' : 'Sorry, this file could not be opened as a photo.');
    setTimeout(() => busy(false), 6000);
  }
}
function dataUrlToBlob(u) { const i = u.indexOf(','), mime = u.slice(5, u.indexOf(';')), bin = atob(u.slice(i + 1)), a = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) a[k] = bin.charCodeAt(k); return new Blob([a], { type: mime }); }
function loadPhoto(src) {            // the embedded data URL, or ?photo=<url>
  if (/^data:/.test(src)) return startLoad(dataUrlToBlob(src));
  return fetch(src).then(r => r.blob()).then(b => startLoad(b)).catch(e => { console.warn('Could not load the photo:', e); if (!model) showWelcome(); });
}
function showWelcome() { loadToken++; model = null; $('welcome').classList.add('show'); build(); }
function loadFile(file) { if (!file || !(/^image\//.test(file.type) || /\.(hei[cf]|jpe?g|png|webp|avif|gif|bmp)$/i.test(file.name))) return; startLoad(file); }
function setName(s) { nameStr = (s || '').trim().toUpperCase().slice(0, 24); localStorage.setItem('ds-name', nameStr); build(); tStart = performance.now(); }

function savePicture() {                 // always the complete held portrait, with name, fresh bursts and skyline
  const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
  const x = c.getContext('2d'); x.setTransform(DPR, 0, 0, DPR, 0, 0);
  const f = newFx(), b = L.box || { x0: W * .3, y0: H * .2, x1: W * .7, y1: H * .7 };
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, a0 = Math.random() * 6.28;
  for (let k = 0; k < 6; k++) { const a = a0 + k * 1.0472, px = clamp(cx + Math.cos(a) * ((b.x1 - b.x0) / 2 + Math.min(W, H) * 0.12), W * 0.06, W * 0.94), py = clamp(cy + Math.sin(a) * ((b.y1 - b.y0) / 2 + Math.min(W, H) * 0.08), H * 0.1, horizon * 0.8); burst(f, px, py, true); }
  for (let i = 0; i < 11; i++) stepFx(f, 0.05, 14, false);       // ~0.55 s so they're open
  render(x, 14, f);
  c.toBlob(bl => { const a = document.createElement('a'); a.href = URL.createObjectURL(bl);
    a.download = (nameStr ? nameStr.replace(/[^A-Z0-9\- ]/g, '').trim().replace(/\s+/g, '-') : 'my') + '-drone-show.png'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
}
function toggleSound() {
  if (!audio.on) { if (!audio.init()) return; if (audio.ac.state === 'suspended') audio.ac.resume(); audio.set(true); } else audio.set(false);
}
function askName() { const s = prompt('Name to write in drones (leave empty for none):', nameStr); if (s !== null) setName(s); }
function replay() { tStart = performance.now(); fxLive = newFx(); }

$('bPhoto').onclick = () => $('file').click(); $('choose').onclick = () => $('file').click();
$('file').onchange = e => { if (e.target.files[0]) { if (!model && $('nameIn').value.trim()) setName($('nameIn').value); loadFile(e.target.files[0]); } e.target.value = ''; };
$('bName').onclick = askName; $('bReplay').onclick = replay; $('bSave').onclick = savePicture; $('bSound').onclick = toggleSound;
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); if (!model && $('nameIn').value.trim()) setName($('nameIn').value); loadFile(e.dataTransfer.files[0]); });
addEventListener('keydown', e => { if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey) return; const k = e.key.toLowerCase();
  if (k === 'u') $('file').click(); else if (k === 'n') askName(); else if (k === 'r') replay(); else if (k === 's') savePicture(); else if (k === 'm') toggleSound(); });
// first click: resume sound if it was on last time; clicking the sky jumps to the reveal
cv.addEventListener('click', () => { if (wantSound && !audio.on && audio.init()) { audio.set(true); wantSound = false; } tStart = performance.now() - 4.8 * 1000; });
document.addEventListener('pointerdown', () => { if (wantSound && !audio.on && audio.init()) { audio.set(true); wantSound = false; } }, { once: false });
// the control bar fades out 2.8 s after the last movement
let hideTimer = 0; const bar = $('bar');
function wake() { bar.classList.remove('hide'); clearTimeout(hideTimer); hideTimer = setTimeout(() => bar.classList.add('hide'), 2800); }
['mousemove', 'pointerdown', 'touchstart', 'keydown'].forEach(ev => addEventListener(ev, wake, { passive: true })); wake();
let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { build(); }, 200); });
updateSoundIcon();

// start: ?photo= beats the embedded photo; no photo -> welcome screen
const src = qs.get('photo') || window.PHOTO_SRC;
build();
if (src) loadPhoto(src); else showWelcome();
requestAnimationFrame(frame);
})();
