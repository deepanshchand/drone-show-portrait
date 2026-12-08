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
// 2. READING THE PHOTO
// ======================================================================
function readPhoto(img) {
  const IW = img.naturalWidth, IH = img.naturalHeight;
  let m = analyse(img, 0, 0, IW, IH);
  const f = m.face;
  // small person (full body / group): crop around the face and redo once
  if (f.h / m.h < 0.24 && f.w / m.w < 0.26) {
    const k = IW / m.w, cw = Math.min(IW, 3.6 * f.w * k), ch = Math.min(IH, 3.3 * f.h * k);
    const cx = clamp(f.cx * k - cw / 2, 0, IW - cw);
    const cy = clamp((f.cy - f.h / 2 - 0.75 * f.h) * k, 0, IH - ch);
    m = analyse(img, cx, cy, cw, ch);
  }
  return m;
}

function analyse(img, sx, sy, sw, sh) {
  // segmentation / face-finding only needs a coarse view; every pixel-level job uses the hi-res layer (buildHiRes)
  const w = 360, h = Math.max(8, Math.round(360 * sh / sw)), n = w * h;
  const x2 = scaleCanvas(img, sx, sy, sw, sh, w, h).getContext('2d', { willReadFrequently: true });
  const d = x2.getImageData(0, 0, w, h).data;
  const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), A = new Uint8Array(n), Y = new Float32Array(n);
  for (let i = 0; i < n; i++) { R[i] = d[i*4]; G[i] = d[i*4+1]; B[i] = d[i*4+2]; A[i] = d[i*4+3]; Y[i] = .299*R[i] + .587*G[i] + .114*B[i]; }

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
    const isBg = new Uint8Array(n), st = [];
    const tryPush = i => { if (isBg[i]) return; if (prot && inOval(i % w, (i / w) | 0, prot)) return; if (A[i] < 128 || bg[i] < tol) { isBg[i] = 1; st.push(i); } };
    for (let x = 0; x < w; x++) { tryPush(x); tryPush((h-1)*w + x); }
    for (let y = 0; y < h; y++) { tryPush(y*w); tryPush(y*w + w - 1); }
    while (st.length) { const i = st.pop(), px = i % w; if (px > 0) tryPush(i-1); if (px < w-1) tryPush(i+1); if (i >= w) tryPush(i-w); if (i < n-w) tryPush(i+w); }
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
  let subj = segment({ cx: w * .5, cy: h * .42, rx: w * .13, ry: h * .18 });
  let face = findFace(subj || new Uint8Array(n).fill(1));
  if (face && subj) { const s2 = segment({ cx: face.cx, cy: face.cy, rx: face.rx * 1.2, ry: face.ry * 1.2 }); if (s2) { subj = s2; face = findFace(s2) || face; } else subj = null; }
  if (!face) face = mk(w * .5, h * .42, w * .26, w * .26 * 1.32);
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
  const bust = new Uint8Array(n); let sy0 = h;
  for (let i = 0; i < n; i++) { if (!subj[i]) continue; const x = i % w, y = (i / w) | 0, dx = (x - face.cx) / (w / 2); if (y < h * .985 - h * .06 * dx * dx) { bust[i] = 1; if (y < sy0) sy0 = y; } }
  // real subject edge against the background (not the bottom curve, not the photo border)
  const edge = [];
  for (let i = 0; i < n; i++) { if (!bust[i]) continue; const x = i % w, y = (i / w) | 0;
    if ((x > 0 && !subj[i-1]) || (x < w-1 && !subj[i+1]) || (y > 0 && !subj[i-w]) || (y < h-1 && !subj[i+w])) edge.push(i); }
  return { w, h, R, G, B, L: Ln, subj, bust, skin, face, FACE_L, avg: [ar, ag, ab], edge, top: sy0,
           crop: { sx, sy, sw, sh }, tone: { lo, hi, gam }, bgc: keptC, bgtol: tol };
}

// ======================================================================
// HIGH-RESOLUTION PHOTO LAYER
//   The 360 px canvas above is only used to find the subject and the face.
//   Everything the viewer actually sees (colour, edges, detail) comes from this
//   layer, which keeps the photograph's own resolution (up to PERF.hiW wide).
// ======================================================================
const PERF = (() => {
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  const small = Math.min(screen.width, screen.height) < 700 || (window.matchMedia && matchMedia('(pointer:coarse)').matches);
  const big = cores >= 8 && mem >= 8;
  return { maxDrones: small ? 30000 : big ? 64000 : cores >= 4 ? 48000 : 32000, hiW: small ? 1100 : big ? 2048 : 1600 };
})();
const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// area-correct downscale: halve repeatedly (no aliasing), then one final high-quality draw
function scaleCanvas(img, sx, sy, sw, sh, tw, th) {
  let cur = img, cx = sx, cy = sy, cw = sw, ch = sh;
  while (cw / tw > 2 || ch / th > 2) {
    const nw = Math.max(tw, Math.ceil(cw / 2)), nh = Math.max(th, Math.ceil(ch / 2)), t = mkCanvas(nw, nh), g = t.getContext('2d');
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(cur, cx, cy, cw, ch, 0, 0, nw, nh);
    cur = t; cx = cy = 0; cw = nw; ch = nh;
  }
  const out = mkCanvas(tw, th), g = out.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(cur, cx, cy, cw, ch, 0, 0, tw, th);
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

// Builds: full-resolution RGBA with a soft subject matte (trimap: coarse mask decides inside/outside, the real
// colours decide the thin edge band), edge colour decontamination (no white fringe), gentle tone curve,
// plus luminance and gradient planes used for adaptive sampling.
function buildHiRes(img, m) {
  const cr = m.crop, aw = m.w, ah = m.h, n = aw * ah;
  const hw = Math.max(aw, Math.min(Math.round(cr.sw), PERF.hiW)), hh = Math.max(8, Math.round(hw * cr.sh / cr.sw));
  const src = scaleCanvas(img, cr.sx, cr.sy, cr.sw, cr.sh, hw, hh).getContext('2d', { willReadFrequently: true }).getImageData(0, 0, hw, hh).data;
  let cm = new Float32Array(n); for (let i = 0; i < n; i++) cm[i] = m.bust[i];
  cm = blur3(blur3(cm, aw, ah), aw, ah);
  const bgc = m.bgc || [], tol = m.bgtol || 40, hasBg = bgc.length > 0;
  let bi = 0;
  const dist = (r, g, b) => { let md = 1e9; for (let k = 0; k < bgc.length; k++) { const c0 = bgc[k], dd = Math.hypot(r - c0[0], g - c0[1], b - c0[2]); if (dd < md) { md = dd; bi = k; } } return md; };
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
  const N2 = hw * hh, out = new Uint8ClampedArray(N2 * 4), sxm = aw / hw, sym = ah / hh;
  const AL = new Uint8Array(N2), BI = new Uint8Array(N2), FL = new Uint8Array(N2);   // colour-based alpha, nearest bg colour, flags: 1 = in coarse mask, 2 = ramp band
  // pass A: coarse mask (smooth) decides inside / outside; the real colours decide the thin band around it
  for (let y = 0; y < hh; y++) {
    const fy = clamp((y + .5) * sym - .5, 0, ah - 1), y0 = fy | 0, y1 = Math.min(ah - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < hw; x++) {
      const fx = clamp((x + .5) * sxm - .5, 0, aw - 1), x0 = fx | 0, x1 = Math.min(aw - 1, x0 + 1), wx = fx - x0, i = y * hw + x;
      const s = (cm[y0 * aw + x0] * (1 - wx) + cm[y0 * aw + x1] * wx) * (1 - wy) + (cm[y1 * aw + x0] * (1 - wx) + cm[y1 * aw + x1] * wx) * wy;
      if (s < 0.04) continue;
      const o = i * 4; let al = 1;
      if (hasBg) { al = sm3(lowT, highT, dist(src[o], src[o + 1], src[o + 2])); BI[i] = bi; } else if (s < 0.96) al = sm3(0.3, 0.9, s);
      if (s < 0.96 && hasBg) al = sm3(0.12, 0.9, al);   // slightly steeper edge; fringe colour is handled in pass C
      FL[i] = s < 0.96 ? 3 : 1; AL[i] = al * 255;
      if (s < 0.96 && al < 0.02) FL[i] = 0;
    }
  }
  // pass A2: below the chin, thin background-coloured structures (white collar piping, stripes, logos) that the coarse mask dropped
  // are kept when they are enclosed by the subject: "thin" = disappears under an opening (erode + dilate) of the background-coloured area.
  const yChin = Math.min(hh - 1, Math.round((m.face.cy + m.face.h * 0.5) * hh / ah));
  if (hasBg) {
    const y0r = Math.max(0, Math.min(hh - 2, yChin - Math.round(0.03 * hh))), rh = hh - y0r, Rr = clamp(Math.round(hw / 230), 3, 10);
    const bgl = new Uint8Array(hw * rh), t1 = new Uint8Array(hw * rh), t2 = new Uint8Array(hw * rh);
    for (let y = 0; y < rh; y++) for (let x = 0; x < hw; x++) { const o = ((y0r + y) * hw + x) * 4; bgl[y * hw + x] = dist(src[o], src[o + 1], src[o + 2]) < lowT ? 1 : 0; }
    const pass = (inp, out, horiz, rad, ero) => {
      const W1 = horiz ? hw : rh, H1 = horiz ? rh : hw;
      for (let a1 = 0; a1 < H1; a1++) for (let b1 = 0; b1 < W1; b1++) {
        let v = ero ? 1 : 0;
        for (let q = -rad; q <= rad; q++) { const bb = b1 + q; let px = 0; if (bb >= 0 && bb < W1) px = horiz ? inp[a1 * hw + bb] : inp[bb * hw + a1]; else px = ero ? 1 : 0; if (ero ? !px : px) { v = ero ? 0 : 1; break; } }
        if (horiz) out[a1 * hw + b1] = v; else out[b1 * hw + a1] = v;
      }
    };
    pass(bgl, t1, true, Rr, true); pass(t1, t2, false, Rr, true); pass(t2, t1, true, Rr + 1, false); pass(t1, t2, false, Rr + 1, false);   // t2 = opened background = "real" background
    // closed coarse mask (fills gaps up to ~6 analysis px) tells us the structure sits inside the subject
    const cl = new Uint8Array(n), cl2 = new Uint8Array(n);
    for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) { let v = 0; for (let q = -3; q <= 3 && !v; q++) for (let r2 = -3; r2 <= 3; r2++) { const xx = x + q, yy = y + r2; if (xx >= 0 && yy >= 0 && xx < aw && yy < ah && m.bust[yy * aw + xx]) { v = 1; break; } } cl[y * aw + x] = v; }
    for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) { let v = 1; for (let q = -3; q <= 3 && v; q++) for (let r2 = -3; r2 <= 3; r2++) { const xx = x + q, yy = y + r2; if (xx < 0 || yy < 0 || xx >= aw || yy >= ah || !cl[yy * aw + xx]) { v = 0; break; } } cl2[y * aw + x] = v; }
    const cand = new Uint8Array(hw * rh);
    for (let y = 0; y < rh; y++) for (let x = 0; x < hw; x++) {
      const i = (y0r + y) * hw + x; if ((FL[i] && AL[i] >= 128) || !bgl[y * hw + x] || t2[y * hw + x]) continue;
      if (!cl2[Math.min(ah - 1, ((y0r + y) * ah / hh) | 0) * aw + Math.min(aw - 1, (x * aw / hw) | 0)]) continue;
      cand[y * hw + x] = 1;
    }
    // keep only long thin components (piping, stripes); compact blobs are background notches, not fabric detail
    const stk = new Int32Array(hw * rh), minLen = 30 * hw / 1424;
    for (let s0 = 0; s0 < cand.length; s0++) {
      if (cand[s0] !== 1) continue;
      let sp3 = 0, cnt = 0, x0c = hw, x1c = 0, y0c = rh, y1c = 0; const comp = []; stk[sp3++] = s0; cand[s0] = 2;
      while (sp3 > 0) { const j = stk[--sp3]; comp.push(j); cnt++; const x = j % hw, y = (j / hw) | 0;
        if (x < x0c) x0c = x; if (x > x1c) x1c = x; if (y < y0c) y0c = y; if (y > y1c) y1c = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= hw || yy >= rh) continue; const k = yy * hw + xx; if (cand[k] === 1) { cand[k] = 2; stk[sp3++] = k; } } }
      const len = Math.hypot(x1c - x0c + 1, y1c - y0c + 1);
      if (len >= minLen && len * len / cnt >= 5.5) for (const j of comp) { const i = (y0r + ((j / hw) | 0)) * hw + (j % hw); FL[i] = 1; AL[i] = 255; }
    }
  }
  // pass B: background that the coarse mask kept (e.g. the protected face oval) is removed if it is background-coloured
  // AND connected to the real outside; flood fill at full resolution from the ramp band inwards.
  if (hasBg) {
    const BG = new Uint8Array(N2), st = new Int32Array(N2); let sp2 = 0;
    for (let i = 0; i < N2; i++) if (FL[i] === 0 || (FL[i] === 3 && AL[i] < 128)) { BG[i] = 1; st[sp2++] = i; }
    while (sp2 > 0) {
      const i = st[--sp2], x = i % hw; const nb = [x > 0 ? i - 1 : -1, x < hw - 1 ? i + 1 : -1, i >= hw ? i - hw : -1, i < N2 - hw ? i + hw : -1];
      for (let k = 0; k < 4; k++) { const j = nb[k]; if (j < 0 || BG[j] || !FL[j] || AL[j] >= 128) continue; BG[j] = 1; st[sp2++] = j; }
    }
    // soft edge: pixels next to removed background keep their colour-based (fractional) alpha, everything else is solid
    for (let i = 0; i < N2; i++) {
      if (!FL[i] || BG[i]) { if (BG[i] && FL[i] === 1) AL[i] = 0; continue; }
      if (FL[i] === 1 && AL[i] < 247) {
        const x = i % hw, y = (i / hw) | 0; let near = false;
        for (let j = -2; j <= 2 && !near; j++) for (let q = -2; q <= 2; q++) { const xx = x + q, yy = y + j; if (xx >= 0 && yy >= 0 && xx < hw && yy < hh && BG[yy * hw + xx]) { near = true; break; } }
        AL[i] = near ? 255 * sm3(0.12, 0.9, AL[i] / 255) : 255;
      }
    }
  }
  // pass C: edge colours, tone, write.
  // The outer ~3 px of the silhouette carry background light (olive / white fringe, also baked into many cut-out photos);
  // their colour is replaced by the colour of the solid subject just inside, while the ALPHA shape (strands, curls) is kept.
  const solid = new Uint8Array(N2); for (let i = 0; i < N2; i++) solid[i] = (FL[i] && AL[i] >= 250) ? 1 : 0;
  const ER = 5, tmpE = new Uint8Array(N2), deep = new Uint8Array(N2);
  for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) { let v = 1; for (let q = -ER; q <= ER && v; q++) { const xx = x + q; if (xx < 0 || xx >= hw || !solid[y * hw + xx]) v = 0; } tmpE[y * hw + x] = v; }
  for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) { let v = 1; for (let q = -ER; q <= ER && v; q++) { const yy = y + q; if (yy < 0 || yy >= hh || !tmpE[yy * hw + x]) v = 0; } deep[y * hw + x] = v; }
  for (let i = 0; i < N2; i++) {
    if (!FL[i] || AL[i] < 5) continue;
    const o = i * 4, al = AL[i] / 255; let r = src[o], g = src[o + 1], b = src[o + 2];
    if (hasBg && al < 0.97) { const B = bgc[BI[i]], ia = Math.max(al, 0.3); r = clamp((r - (1 - al) * B[0]) / ia, 0, 255); g = clamp((g - (1 - al) * B[1]) / ia, 0, 255); b = clamp((b - (1 - al) * B[2]) / ia, 0, 255); }
    if (hasBg && !deep[i]) {
      const x = i % hw, y = (i / hw) | 0; let ir = 0, ig = 0, ib = 0, n2 = 0;
      for (let j = -9; j <= 9; j++) { const yy = y + j; if (yy < 0 || yy >= hh) continue; for (let q = -9; q <= 9; q++) { const xx = x + q; if (xx < 0 || xx >= hw) continue; const k2 = yy * hw + xx; if (deep[k2]) { const o2 = k2 * 4; ir += src[o2]; ig += src[o2 + 1]; ib += src[o2 + 2]; n2++; } } }
      if (n2 >= 6) { const t2 = al < 0.97 ? 0.95 : 0.88; r = r * (1 - t2) + ir / n2 * t2; g = g * (1 - t2) + ig / n2 * t2; b = b * (1 - t2) + ib / n2 * t2; }
    }
    const k = lut[Math.min(1023, ((.299 * r + .587 * g + .114 * b) * 4) | 0)];
    let rr = r * k, gg = g * k, bb = b * k; const mx = Math.max(rr, gg, bb); if (mx > 255) { const q = 255 / mx; rr *= q; gg *= q; bb *= q; }
    out[o] = rr; out[o + 1] = gg; out[o + 2] = bb; out[o + 3] = AL[i];
  }
  const Y = new Uint8Array(hw * hh), G = new Uint8Array(hw * hh);
  for (let i = 0; i < hw * hh; i++) Y[i] = (.299 * out[i * 4] + .587 * out[i * 4 + 1] + .114 * out[i * 4 + 2]) | 0;
  for (let y = 1; y < hh - 1; y++) for (let x = 1; x < hw - 1; x++) { const i = y * hw + x; G[i] = Math.min(255, Math.abs(Y[i + 1] - Y[i - 1]) + Math.abs(Y[i + hw] - Y[i - hw])); }
  // average skin colour of the face (tone-matched to this layer), used for the blink eyelids
  const f = m.face; let sr = 0, sg = 0, sb = 0, sa = 0;
  for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) {
    const i = y * aw + x, a1 = (x - f.cx) / (f.rx * .55), b1 = (y - f.cy) / (f.ry * .55); if (a1 * a1 + b1 * b1 > 1 || !m.skin[i]) continue;
    const o = (Math.min(hh - 1, (y * hh / ah) | 0) * hw + Math.min(hw - 1, (x * hw / aw) | 0)) * 4; sr += out[o]; sg += out[o + 1]; sb += out[o + 2]; sa++;
  }
  const skinAvg = sa ? [sr / sa, sg / sa, sb / sa] : [200, 150, 125];
  const cvH = mkCanvas(hw, hh); cvH.getContext('2d').putImageData(new ImageData(out, hw, hh), 0, 0);
  return { w: hw, h: hh, d: out, Y, G, skinAvg, cv: cvH };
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
// 3 + 4. LAYOUT, ADAPTIVE DRONE SAMPLING AND THE PHOTOGRAPHIC CACHE
// ======================================================================
let cacheCv = null;                       // pre-rendered photographic portrait (static layer); hair and eyes are separate layers
const LUT_N = 512, EXP_LUT = new Float32Array(LUT_N + 1);
for (let i = 0; i <= LUT_N; i++) EXP_LUT[i] = Math.exp(-0.5 * (i / LUT_N) * 6.25);   // gaussian, q = d^2/sigma^2 in 0..6.25

function makeDrones() {
  const m = model, hi = m.hi, AW = m.w, AH = m.h, f = m.face;
  const textH = nameStr ? Math.min(H * 0.06, W * 0.1) : 0, gap = nameStr ? H * 0.02 : 0;
  const room = horizon - H * (W > H ? 0.14 : 0.11);
  const scale = Math.min(W * 0.9 / AW, (room - textH - gap - H * 0.065) / AH);   // leave the hover margin so the name clears the skyline
  const pw = AW * scale, ph = AH * scale, spare = room - ph - gap - textH;
  let top = W > H ? spare - H * 0.04 : spare * 0.45; top = Math.max(top, H * 0.025);
  const left = (W - pw) / 2, blockH = ph + gap + textH;

  // ---- drone density: budget by device, then spacing from the subject's on-screen area ----
  let area = 0; for (let i = 0; i < AW * AH; i++) if (m.bust[i]) area++;
  area *= scale * scale;
  sp = clamp(Math.sqrt(area / (0.866 * (PERF.maxDrones / 1.55))), 1.35, 4.5);   // 1.55 = average extra density from the detail pass
  dotR = clamp(Math.min(W, H) / 520, 1.4, 2.2);                                  // size of a drone while it flies
  const rowStep = sp * 0.866, pxX = pw / hi.w, pxY = ph / hi.h;                   // css px per hi-res photo pixel
  const cAx = Math.max(0, Math.round(sp / pxX / 2)), cAy = Math.max(0, Math.round(rowStep / pxY / 2));

  // ---- area-average colour of the photo under a drone (bilinear when the cell is under one photo pixel) ----
  let sR = 0, sG = 0, sB = 0, sA = 0, sY = 0, sGr = 0;
  function sample(hx, hy, ax, ay) {
    const D = hi.d, HW = hi.w, HH = hi.h;
    if (ax === 0 && ay === 0) {
      const fx = clamp(hx - .5, 0, HW - 1.001), fy = clamp(hy - .5, 0, HH - 1.001), x0 = fx | 0, y0 = fy | 0, wx = fx - x0, wy = fy - y0;
      let r = 0, g = 0, b = 0, a = 0, gr = 0;
      for (let k = 0; k < 4; k++) {
        const xx = x0 + (k & 1), yy = y0 + (k >> 1), w = ((k & 1) ? wx : 1 - wx) * ((k >> 1) ? wy : 1 - wy), o = (yy * HW + xx) * 4, al = D[o + 3] * w;
        r += D[o] * al; g += D[o + 1] * al; b += D[o + 2] * al; a += al; gr += hi.G[yy * HW + xx] * w;
      }
      if (a < 1e-3) { sR = sG = sB = sA = sY = 0; sGr = gr; return; }
      sR = r / a; sG = g / a; sB = b / a; sA = a / 255; sGr = gr;
    } else {
      const cx = Math.min(HW - 1, hx | 0), cy = Math.min(HH - 1, hy | 0), x0 = Math.max(0, cx - ax), x1 = Math.min(HW - 1, cx + ax), y0 = Math.max(0, cy - ay), y1 = Math.min(HH - 1, cy + ay);
      let r = 0, g = 0, b = 0, a = 0, gr = 0, cnt = 0;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const o = (y * HW + x) * 4, al = D[o + 3]; r += D[o] * al; g += D[o + 1] * al; b += D[o + 2] * al; a += al; gr += hi.G[y * HW + x]; cnt++;
      }
      sGr = gr / cnt; sA = a / (255 * cnt);
      if (a < 1e-3) { sR = sG = sB = 0; return; }
      sR = r / a; sG = g / a; sB = b / a;
    }
    sY = .299 * sR + .587 * sG + .114 * sB;
  }
  // local detail: add back (a fraction of) what the cell average washed out - keeps edges and texture crisp
  function detailBoost(hx, hy) {
    const xi = Math.min(hi.w - 1, hx | 0), yi = Math.min(hi.h - 1, hy | 0), dY = (hi.Y[yi * hi.w + xi] - sY) * 0.4;
    sR = clamp(sR + dY, 0, 255); sG = clamp(sG + dY, 0, 255); sB = clamp(sB + dY, 0, 255);
  }

  // ---- pass 1: base hex grid over the whole portrait ----
  const bU = [], bV = [], bR = [], bG = [], bB = [], bA = [], bGr = [], bCore = [];
  for (let row = 0, v = 0; v < ph; row++, v = row * rowStep) {
    for (let u = (row & 1) ? sp / 2 : 0, col = 0; u < pw; u += sp, col++) {
      sample(u / pxX, v / pxY, cAx, cAy);
      if (sA < 0.04) continue;
            bU.push(u); bV.push(v); bR.push(sR); bG.push(sG); bB.push(sB); bA.push(sA); bGr.push(sGr); bCore.push((row % 2 === 0 && col % 3 === 0 && sA > 0.8) ? 1 : 0);
    }
  }
  const gs = []; for (let i = 0; i < bU.length; i++) if (bA[i] > 0.9) gs.push(bGr[i]);
  const gThr = Math.max(pct(gs, 0.82), 8);

  // ---- pass 2: create drones; cells with detail (eyes, brows, lips, hair strands, silhouette) get a 4x denser lattice ----
  const out = [], headTop = m.top, headBot = f.cy + f.h * 0.5, FL = m.FACE_L;
  const hAx = Math.max(0, Math.round(cAx / 2)), hAy = Math.max(0, Math.round(cAy / 2));
  function add(u, v, r, g, b, a, sig, core) {
    const y = v / scale, fadeA = 0.12 + 0.88 * sm3(0, 1, (AH * 0.985 - y) / (AH * 0.2)), col = [r, g, b], fc = flightCol(col);
    const d = { tx: left + u, ty: top + v, u, v, col, fc, a: fadeA * (a > 0.5 ? 1 : a * 2), am: a * fadeA, sig, core: core ? 1 : 0, live: false, sw: 0, side: 0, name: false };
    out.push(d); return d;
  }
  for (let i = 0; i < bU.length; i++) {
    const u = bU[i], v = bV[i], detail = bGr[i] >= gThr || bA[i] < 0.96;
    add(u, v, bR[i], bG[i], bB[i], bA[i], (detail ? 0.34 : 0.5) * sp, bCore[i]);
    if (detail) {
      const ex = [[u + sp / 2, v], [u + sp / 4, v + rowStep / 2], [u + 3 * sp / 4, v + rowStep / 2]];
      for (const [eu, ev] of ex) {
        if (eu >= pw || ev >= ph) continue;
        sample(eu / pxX, ev / pxY, hAx, hAy); if (sA < 0.04) continue; 
        add(eu, ev, sR, sG, sB, sA, 0.34 * sp, 0);
      }
    }
  }

  setupFaceLayers(m, hi, scale, left, top, pw, ph, pxX, pxY);

  // ---- the name in single-stroke drone letters (never a filled font sampled on a grid) ----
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
    for (const p of kept) out.push({ tx: p[0], ty: p[1], u: 0, v: 0, col: [255, 196, 140], fc: [255, 196, 140], a: 1, am: 1, core: 1, live: false, sw: 0, side: 0, name: true });
  }

  // while drones fly only a lead subset (+ every 5th of the rest) is animated and drawn: same look, a fraction of the cost; the still portrait comes from the cache
  out.forEach((d, k) => { d.fl = d.core || d.name || (k % 5 === 0); });
  // strings for drawing the lit (flying) dots
  for (const d of out) { d.cs = rgbs(d.fc); d.cs2 = toWhite(d.fc); }
  // launch spots behind the skyline (sorted left to right by target x, 10 rows)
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
  drones = out;
  L = { left, top, pw, ph, blockH, scale, gcx: W / 2, gcy: top + blockH * 0.47, gR: 0.4 * Math.min(pw, blockH),
        pivX: left + f.cx * scale, pivY: top + (f.cy + f.h / 2) * scale,
        face: { x: left + f.cx * scale, y: top + f.cy * scale, rx: f.rx * scale * 1.15, ry: f.ry * scale * 1.15 },
        box: { x0: left, y0: top, x1: left + pw, y1: top + blockH }, skinAvg: hi.skinAvg, ptop: top + headTop * scale, pbot: top + headBot * scale };
  buildCache();
}

// ---------- face layers: hair-sway mask and natural blink (closed-eye patches cut from the photo itself) ----------
let hairSw = null, hairM = null, eyes = [], FG = null;
function setupFaceLayers(m, hi, scale, left, top, pw, ph, pxX, pxY) {
  const AW = m.w, AH = m.h, f = m.face, FL = m.FACE_L, headTop = m.top, headBot = f.cy + f.h * 0.5;
  FG = { AW, AH, scale, headTop };
  // hair sway weight per analysis pixel (same rule as before: dark / non-skin pixels on the head, stronger lower down and away from the face)
  hairSw = new Float32Array(AW * AH); const hm0 = new Float32Array(AW * AH);
  for (let y = Math.max(0, Math.floor(headTop - 2)); y <= Math.min(AH - 1, Math.floor(f.cy + f.h * 0.6)); y++) for (let x = 0; x < AW; x++) {
    const i = y * AW + x; if (m.skin[i]) continue;
    if ((.299 * m.R[i] + .587 * m.G[i] + .114 * m.B[i]) >= 150 && m.L[i] > 0.45) continue;
    const wy = clamp((y - headTop) / Math.max(1, headBot - headTop), 0, 1), e = Math.hypot((x - f.cx) / f.rx, (y - f.cy) / f.ry), sw = wy * sm3(1, 1.5, e) * (1 - sm3(f.cy + 0.1 * f.h, f.cy + 0.5 * f.h, y));   // fades out well before the neck / collar
    hairSw[i] = sw; hm0[i] = sm3(0.03, 0.12, sw);
  }
  hairM = blur3(hm0, AW, AH);
  // natural blink: the eye region is replaced by lid skin (colour interpolated top -> bottom from the real skin around each eye)
  // plus a soft lash line. The upper lid sweeps down over the open eye (see drawDrones).
  eyes = [];
  const fTop = f.cy - f.h / 2, em = new Float32Array(AW * AH);
  for (let y = Math.max(0, Math.floor(fTop + 0.345 * f.h)); y < Math.min(AH, Math.ceil(fTop + 0.455 * f.h)); y++) for (let x = 0; x < AW; x++) {
    const a1 = (x - f.cx) / (f.rx * 0.95), b1 = (y - f.cy) / (f.ry * 0.95), i = y * AW + x;
    if (a1 * a1 + b1 * b1 <= 1 && m.L[i] < FL * 0.62) em[i] = 1;
  }
  const eb = blur3(blur3(blur3(blur3(em, AW, AH), AW, AH), AW, AH), AW, AH), kx = hi.w / AW, ky = hi.h / AH, yRef = .299 * hi.skinAvg[0] + .587 * hi.skinAvg[1] + .114 * hi.skinAvg[2];
  const ebAt = (lx, ly) => { const fx = clamp(lx, 0, AW - 1.001), fy = clamp(ly, 0, AH - 1.001), x0 = fx | 0, y0 = fy | 0, wx = fx - x0, wy = fy - y0;
    return (eb[y0 * AW + x0] * (1 - wx) + eb[y0 * AW + x0 + 1] * wx) * (1 - wy) + (eb[(y0 + 1) * AW + x0] * (1 - wx) + eb[(y0 + 1) * AW + x0 + 1] * wx) * wy; };
  for (let eye = 0; eye < 2; eye++) {
    // eye geometry from the dark pixels (iris / lashes) of this eye; the lid patch is a soft ellipse around them
    // darkest pixels of this eye in the eye band -> largest connected cluster -> trimmed extent (ignores stray brow / shadow pixels)
    const pts = [], dk = new Uint8Array(AW * AH);
    for (let y = Math.max(0, Math.floor(fTop + 0.345 * f.h)); y < Math.min(AH, Math.ceil(fTop + 0.455 * f.h)); y++) for (let x = 0; x < AW; x++) {
      const i = y * AW + x; if (em[i] && ((x < f.cx) === (eye === 0)) && m.L[i] < FL * 0.5) { dk[i] = 1; }
    }
    let best = [], seen = new Uint8Array(AW * AH);
    for (let i0 = 0; i0 < AW * AH; i0++) if (dk[i0] && !seen[i0]) {
      const st = [i0], cl = []; seen[i0] = 1;
      while (st.length) { const j = st.pop(); cl.push(j); const x = j % AW, y = (j / AW) | 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= AW || yy >= AH) continue; const k = yy * AW + xx; if (dk[k] && !seen[k]) { seen[k] = 1; st.push(k); } } }
      if (cl.length > best.length) best = cl;
    }
    if (best.length < 5) continue;
    const xs = best.map(j => j % AW).sort((a, b) => a - b), ysr = best.map(j => (j / AW) | 0).sort((a, b) => a - b);
    const xmin = xs[Math.floor(0.03 * xs.length)], xmax = xs[Math.ceil(0.97 * xs.length) - 1], wd = Math.max(4, xmax - xmin + 1);
    const ecx = (xmin + xmax) / 2, ecy = ysr[ysr.length >> 1] + 0.05 * wd, erx = 0.72 * wd, ery = 0.42 * wd;
    const hx0 = clamp(Math.floor((ecx - erx * 1.5) * kx), 0, hi.w - 2), hx1 = clamp(Math.ceil((ecx + erx * 1.5) * kx), hx0 + 2, hi.w), hy0 = clamp(Math.floor((ecy - ery * 2.2) * ky), 0, hi.h - 2), hy1 = clamp(Math.ceil((ecy + ery * 2.2) * ky), hy0 + 2, hi.h);
    const ew = hx1 - hx0, eh = hy1 - hy0, Wt = new Float32Array(ew * eh), img = new ImageData(ew, eh), D = img.data;
    for (let yy = 0; yy < eh; yy++) for (let xx = 0; xx < ew; xx++) {
      const a1 = ((hx0 + xx + .5) / kx - .5 - ecx) / erx, b1 = ((hy0 + yy + .5) / ky - .5 - ecy) / ery, r = Math.sqrt(a1 * a1 + b1 * b1);
      Wt[yy * ew + xx] = 1 - sm3(0.72, 1.0, r);
    }
    // closed lid = the surrounding real skin diffused into the eye area (harmonic inpainting; brows / lashes / shadow are treated as unknown)
    const n2 = ew * eh, fr = new Float32Array(n2), fg = new Float32Array(n2), fb = new Float32Array(n2), known = new Uint8Array(n2);
    let kr = 0, kg = 0, kb = 0, kn = 0;
    for (let yy = 0; yy < eh; yy++) for (let xx = 0; xx < ew; xx++) {
      const i = yy * ew + xx, o = ((hy0 + yy) * hi.w + hx0 + xx) * 4;
      if (Wt[i] < 0.03 && hi.d[o + 3] > 240 && hi.Y[(hy0 + yy) * hi.w + hx0 + xx] >= yRef * 0.62) { known[i] = 1; fr[i] = hi.d[o]; fg[i] = hi.d[o + 1]; fb[i] = hi.d[o + 2]; kr += fr[i]; kg += fg[i]; kb += fb[i]; kn++; }
    }
    if (kn < 20) continue;
    kr /= kn; kg /= kn; kb /= kn;
    for (let i = 0; i < n2; i++) if (!known[i]) { fr[i] = kr; fg[i] = kg; fb[i] = kb; }
    for (let it = 0; it < 160; it++) for (let yy = 1; yy < eh - 1; yy++) for (let xx = 1; xx < ew - 1; xx++) {
      const i = yy * ew + xx; if (known[i]) continue;
      fr[i] = (fr[i - 1] + fr[i + 1] + fr[i - ew] + fr[i + ew]) * 0.25; fg[i] = (fg[i - 1] + fg[i + 1] + fg[i - ew] + fg[i + ew]) * 0.25; fb[i] = (fb[i - 1] + fb[i + 1] + fb[i - ew] + fb[i + ew]) * 0.25;
    }
    let gy0 = eh, gy1 = 0; for (let yy = 0; yy < eh; yy++) for (let xx = 0; xx < ew; xx++) if (Wt[yy * ew + xx] > 0.3) { if (yy < gy0) gy0 = yy; if (yy > gy1) gy1 = yy; }
    const gsp = Math.max(1, gy1 - gy0), th = Math.max(1.2, 0.05 * gsp);
    for (let xx = 0; xx < ew; xx++) {
      const xt = xx / Math.max(1, ew - 1), yl = gy0 + 0.55 * gsp + 0.18 * gsp * (1 - (2 * xt - 1) * (2 * xt - 1)), amp = Math.pow(Math.max(0, Math.sin(Math.PI * xt)), 0.35);
      for (let yy = 0; yy < eh; yy++) {
        const i = yy * ew + xx, w = Wt[i]; if (w <= 0) continue;
        const dl = (yy - yl) / th, dc = (yy - (gy0 + 0.12 * gsp)) / Math.max(1.5, 0.08 * gsp), k0 = (1 - 0.55 * amp * Math.exp(-dl * dl)) * (1 - 0.06 * Math.exp(-dc * dc)), o = i * 4;
        const cxn = (xx / ew - 0.5) * 2, cyn = (yy - (gy0 + 0.5 * gsp)) / Math.max(1, gsp), shade = 1 - 0.04 * Math.exp(-(cxn * cxn * 1.2 + cyn * cyn * 2.2)) * w;   // lids sit a touch darker than the brow bone
        const grain = (((xx * 73856093) ^ (yy * 19349663)) & 255) / 255 - 0.5, k = k0 * shade, gr = grain * 5;                                     // same fine grain as skin
        D[o] = clamp(fr[i] * k + gr, 0, 255); D[o + 1] = clamp(fg[i] * k + gr, 0, 255); D[o + 2] = clamp(fb[i] * k + gr, 0, 255); D[o + 3] = w * 255;
      }
    }
    const cv = mkCanvas(ew, eh); cv.getContext('2d').putImageData(img, 0, 0);
    eyes.push({ cv, tmp: mkCanvas(ew, eh), x: hx0 / hi.w * pw, y: hy0 / hi.h * ph, w: ew / hi.w * pw, h: eh / hi.h * ph, ew, eh });
  }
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

// ---------- the photographic layer ----------
// 1. every drone is splatted (gaussian sized to its own spacing, weight-normalised) = the drone-formed picture;
// 2. the same area of the source photograph is resampled to device pixels; whatever detail is finer than the drone
//    spacing (skin texture, hair strands, piping, lashes) is the photo minus its own blur, and is added back.
// The result is split into a static layer and a hair layer (swayed in strips), and built in small time slices so the page never freezes.
let hairCv = null, hairAmp = null, hairY0 = 0, hairStrip = 2, cacheJob = 0;
function buildCache() {
  cacheCv = null; hairCv = null; const job = ++cacheJob; if (!drones.length) return;
  const gen = cacheGen(job);
  (function step() {
    if (job !== cacheJob) return;
    const t0 = performance.now(); let r; do { r = gen.next(); } while (!r.done && performance.now() - t0 < 22);
    if (!r.done) setTimeout(step, 0);
  })();
}
function* cacheGen(job) {
  const hi = model.hi, AW = FG.AW, AH = FG.AH, scale = FG.scale;
  let CS = Math.min(DPR, 3); while (CS > 1 && L.pw * CS * L.ph * CS > 4.5e6) CS -= 0.25;
  const cw = Math.ceil(L.pw * CS), ch = Math.ceil(L.ph * CS), n = cw * ch;
  // 1. drone reconstruction
  const accR = new Float32Array(n), accG = new Float32Array(n), accB = new Float32Array(n), accA = new Float32Array(n);
  let cnt = 0;
  for (const d of drones) {
    if (d.name) continue;
    if (++cnt % 2500 === 0) yield;
    const sg = Math.max(0.6, d.sig * CS), cx = d.u * CS, cy = d.v * CS, rr = Math.ceil(2.5 * sg), inv = 1 / (sg * sg), r0 = d.col[0], g0 = d.col[1], b0 = d.col[2];
    const x0 = Math.max(0, Math.floor(cx - rr)), x1 = Math.min(cw - 1, Math.ceil(cx + rr)), y0 = Math.max(0, Math.floor(cy - rr)), y1 = Math.min(ch - 1, Math.ceil(cy + rr));
    for (let y = y0; y <= y1; y++) { const dy = y + .5 - cy, row = y * cw;
      for (let x = x0; x <= x1; x++) {
        const dx = x + .5 - cx, q = (dx * dx + dy * dy) * inv; if (q >= 6.25) continue;
        const w = EXP_LUT[(q * (LUT_N / 6.25)) | 0], i = row + x;
        accR[i] += w * r0; accG[i] += w * g0; accB[i] += w * b0; accA[i] += w;
      } }
  }
  yield;
  // 2. the photograph resampled to device pixels (area-correct), premultiplied planes + their blur
  const Pd = scaleCanvas(hi.cv, 0, 0, hi.w, hi.h, cw, ch).getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cw, ch).data;
  yield;
  const pr = new Float32Array(n), pg = new Float32Array(n), pb = new Float32Array(n), pa = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = Pd[i * 4 + 3] / 255; pa[i] = a; pr[i] = Pd[i * 4] * a; pg[i] = Pd[i * 4 + 1] * a; pb[i] = Pd[i * 4 + 2] * a; }
  const rad = Math.max(1, Math.round(0.6 * sp * CS));     // one box pass (radius matched to the old two-pass blur)
  const br = boxBlurF(pr, cw, ch, rad); yield; const bg = boxBlurF(pg, cw, ch, rad); yield; const bb = boxBlurF(pb, cw, ch, rad); yield; const ba = boxBlurF(pa, cw, ch, rad); yield;
  // 3. compose: drone colour + restored fine detail, then split into static / hair layers
  const hs = hairStrip, hRows = []; let hy0 = ch, hy1 = -1;
  const hairAt = (x, y) => {    // bilinear hair mask at a device pixel
    const fx = clamp((x + .5) / CS / scale - .5, 0, AW - 1.001), fy = clamp((y + .5) / CS / scale - .5, 0, AH - 1.001), x0 = fx | 0, y0 = fy | 0, wx = fx - x0, wy = fy - y0;
    return (hairM[y0 * AW + x0] * (1 - wx) + hairM[y0 * AW + x0 + 1] * wx) * (1 - wy) + (hairM[(y0 + 1) * AW + x0] * (1 - wx) + hairM[(y0 + 1) * AW + x0 + 1] * wx) * wy; };
  const yLo = Math.max(0, Math.floor((FG.headTop - 4) * scale * CS)), yHi = Math.min(ch - 1, Math.ceil(model.face.cy * scale * CS + model.face.h * 0.7 * scale * CS));
  const stat = new ImageData(cw, ch), SD = stat.data, hairImg = new ImageData(cw, Math.max(1, yHi - yLo + 1)), HD = hairImg.data;
  for (let y = 0; y < ch; y++) {
    if ((y & 63) === 0) yield;
    const yl = y / CS / scale, fade = 0.12 + 0.88 * sm3(0, 1, (AH * 0.985 - yl) / (AH * 0.2)), inHair = y >= yLo && y <= yHi;
    for (let x = 0; x < cw; x++) {
      const i = y * cw + x, a = pa[i]; if (a < 0.004) continue;
      let r = pr[i] / a, g = pg[i] / a, b = pb[i] / a;                                   // the photo colour
      const wA = accA[i], bA = ba[i];
      if (wA > 0.05 && bA > 0.02) {                                                      // drone colour + (photo - its own blur)
        r = accR[i] / wA + (r - br[i] / bA); g = accG[i] / wA + (g - bg[i] / bA); b = accB[i] / wA + (b - bb[i] / bA);
      }
      r = clamp(r, 0, 255); g = clamp(g, 0, 255); b = clamp(b, 0, 255);
      const al = a * fade * 255, m = inHair ? hairAt(x, y) : 0, o = i * 4;
      SD[o] = r; SD[o + 1] = g; SD[o + 2] = b; SD[o + 3] = al * (1 - m);
      if (m > 0.004) { const o2 = ((y - yLo) * cw + x) * 4; HD[o2] = r; HD[o2 + 1] = g; HD[o2 + 2] = b; HD[o2 + 3] = al * m; }
    }
  }
  yield;
  const cvS = mkCanvas(cw, ch); cvS.getContext('2d').putImageData(stat, 0, 0);
  const cvH = mkCanvas(cw, hairImg.height); cvH.getContext('2d').putImageData(hairImg, 0, 0);
  // per-strip sway amplitude from the analysis-resolution weights
  const nS = Math.ceil((yHi - yLo + 1) / CS / hs), amp = new Float32Array(nS);
  for (let k = 0; k < nS; k++) {
    const ya = clamp(Math.round(((yLo / CS) + k * hs) / scale), 0, AH - 1), yb = clamp(Math.round(((yLo / CS) + (k + 1) * hs) / scale), ya + 1, AH); let s = 0, c2 = 0;
    for (let y = ya; y < yb; y++) for (let x = 0; x < AW; x++) { const w = hairSw[y * AW + x]; if (w > 0.03) { s += w; c2++; } }
    amp[k] = c2 ? s / c2 : 0;
  }
  if (job !== cacheJob) return;
  if (window.__cacheLog) console.log('cache ready ms', Math.round(performance.now())); hairCv = cvH; hairAmp = amp; hairY0 = yLo / CS; cacheCS = CS; cacheCv = cvS;
}
let cacheCS = 1;

// ======================================================================
// 5. THE SHOW (27 s loop)
// ======================================================================
const BLINKS = [1.2, 5.1, 5.45, 9.6, 13.4];
function blinkAmt(t) { const T = t % 15.5; for (const b of BLINKS) { const u = (T - b) / 0.26; if (u >= 0 && u <= 1) return Math.pow(Math.sin(Math.PI * u), 0.7); } return 0; }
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
// (used for flying non-lead drones, swaying hair and blink eyelids; the still portrait comes from cacheCv)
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

let arcI = null, arcX = null, arcY = null, arcA = null;
function drawDrones(c, t) {
  if (!drones.length) return;
  if (!arcI || arcI.length < drones.length) { arcI = new Int32Array(drones.length); arcX = new Float32Array(drones.length); arcY = new Float32Array(drones.length); arcA = new Float32Array(drones.length); }
  const rot = rotAt(t), bl = blinkAmt(t), fade = 1 - sm3(26, 27, t), R = dotR, R2 = R * 0.58;
  const ca = cacheCv ? sm3(7.0, 8.4, t) * (1 - sm3(19.3, 20.6, t)) : 0;   // how much of the portrait is shown by the cached photographic layer
  const lf = (1 - ca) * (1 - ca);                                            // flying drones melt away faster than the photograph resolves (no screen-door overlay)
  const rs = Math.max(0.9, sp * 0.55);                                       // radius of the faint extra drones in flight
  clearLive(); useMask = ca > 0.003;
  let na = 0;
  for (let i = 0; i < drones.length; i++) {
    const d = drones[i]; let x, y, A;
    if (!d.fl) continue;
    if (t < 1.2) { x = d.lx; y = d.ly; A = 0.5 * sstep((t - d.d * 2.5) / 0.5); }
    else if (t < 4) { const q = Q(t, 1.2, 4, d.d); globePt(d, rot); x = lerp(d.lx, G.x, q); y = lerp(d.ly, G.y, q); A = lerp(0.5, G.b, q); }
    else if (t < 4.8) { globePt(d, rot); x = G.x; y = G.y; A = G.b; }
    else if (t < 8.3) { const q = Q(t, 4.8, 8.3, d.d); globePt(d, rot); const gx = G.x, gy = G.y, gb = G.b; portraitPt(d, t); x = lerp(gx, P.x, q); y = lerp(gy, P.y, q); A = lerp(gb, d.a, q); }
    else if (t < 19.3) { portraitPt(d, t); x = P.x; y = P.y; A = d.a; }
    else if (t < 22.8) { const q = Q(t, 19.3, 22.8, d.d); globePt(d, rot); portraitPt(d, t); x = lerp(P.x, G.x, q); y = lerp(P.y, G.y, q); A = lerp(d.a, G.b, q); }
    else if (t < 26.2) { const q = Q(t, 22.8, 26.2, d.d); globePt(d, rot); x = lerp(G.x, d.lx, q); y = lerp(G.y, d.ly, q); A = lerp(G.b, 0.5, q); }
    else { x = d.lx; y = d.ly; A = 0.5; }
    A *= fade; if (A < 0.01) continue;
    if (d.name) { arcI[na] = i; arcX[na] = x; arcY[na] = y; arcA[na] = A; na++; continue; }
    if (lf < 0.01) continue;
    if (d.core) { arcI[na] = i; arcX[na] = x; arcY[na] = y; arcA[na] = A * lf; na++; }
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
    if (ca > 0.9 && bl > 0.01) for (const e of eyes) {   // blink: the upper lid sweeps down over the eye and back up
      const g = e.tmp.getContext('2d'); g.globalCompositeOperation = 'copy'; g.drawImage(e.cv, 0, 0); g.globalCompositeOperation = 'destination-in';
      const reveal = bl * 1.2, feather = 0.25, p1 = clamp(reveal - feather, 0, 1), p2 = clamp(reveal, p1 + 0.001, 1), gr = g.createLinearGradient(0, 0, 0, e.eh);
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(p1, 'rgba(0,0,0,1)'); gr.addColorStop(p2, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, e.ew, e.eh); g.globalCompositeOperation = 'source-over';
      c.drawImage(e.tmp, L.left + e.x, L.top + e.y, e.w, e.h);
    }
    c.restore();
  }
  flushLive(c);
  for (let k = 0; k < na; k++) {                      // lead drones and the name: solid dots with a brighter centre
    const d = drones[arcI[k]]; c.globalAlpha = arcA[k];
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
  W = innerWidth; H = innerHeight; DPR = Math.min(2, window.devicePixelRatio || 1); horizon = H * 0.965;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  makeSkyline(); drones = []; L = {}; cacheCv = null; hairCv = null; eyes = []; initLive();
  if (model) makeDrones();
  fxLive = newFx();
}
const tick = () => new Promise(r => setTimeout(r, 0));
function busy(on) { const b = $('busy'); if (b) b.classList.toggle('show', on); }
function loadPhoto(src, keepName) {
  const img = new Image(); if (!/^data:|^blob:/.test(src)) img.crossOrigin = 'anonymous';
  img.onload = async () => {
    try {
      busy(true); await tick();
      const m = readPhoto(img); await tick();          // coarse pass: subject, face, background model
      m.hi = buildHiRes(img, m); await tick();         // full-resolution layer with soft matte
      model = m; $('welcome').classList.remove('show'); build(); tStart = performance.now();
    } catch (e) { console.warn('Could not read this photo:', e); if (!model) showWelcome(); }
    busy(false);
  };
  img.onerror = () => { console.warn('Could not load the photo'); if (!model) showWelcome(); };
  img.src = src;
}
function showWelcome() { model = null; $('welcome').classList.add('show'); build(); }
function loadFile(file) { if (!file || !/^image\//.test(file.type)) return; const fr = new FileReader(); fr.onload = () => loadPhoto(fr.result); fr.readAsDataURL(file); }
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
