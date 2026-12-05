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
  const w = 360, h = Math.max(8, Math.round(360 * sh / sw)), n = w * h;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x2 = c.getContext('2d', { willReadFrequently: true });
  x2.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  const d = x2.getImageData(0, 0, w, h).data;
  const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), A = new Uint8Array(n), Y = new Float32Array(n);
  for (let i = 0; i < n; i++) { R[i] = d[i*4]; G[i] = d[i*4+1]; B[i] = d[i*4+2]; A[i] = d[i*4+3]; Y[i] = .299*R[i] + .587*G[i] + .114*B[i]; }

  // a) learn the background colours (top 3 rows + outer 3 columns of the upper 62%)
  const samples = [];
  for (let y = 0; y < 3; y++) for (let x = 0; x < w; x++) samples.push(y * w + x);
  for (let y = 0; y < h * 0.62; y++) for (let x = 0; x < 3; x++) { samples.push(y * w + x); samples.push(y * w + w - 1 - x); }
  const S = samples.filter(i => A[i] >= 128);
  const bg = new Float32Array(n).fill(1e9); let tol = 40;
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
  return { w, h, R, G, B, L: Ln, subj, bust, skin, face, FACE_L, avg: [ar, ag, ab], edge, top: sy0 };
}

// ======================================================================
// colours (rich and bright, like an ASCII-art portrait)
// ======================================================================
function tint(r, g, b) {
  let c = [r * 1.35 + 30, g * 1.35 + 20, b * 1.35 + 25];
  const m = (c[0] + c[1] + c[2]) / 3;
  c = c.map(v => Math.max(0, m + (v - m) * 1.45));
  const mx = Math.max(c[0], c[1], c[2]) || 1;
  return c.map(v => v * 255 / mx);
}
const rgbs = c => 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')';
const toWhite = c => rgbs(c.map(v => v + (255 - v) * 0.7));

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
// 3 + 4. LAYOUT AND DRONES
// ======================================================================
function makeDrones() {
  const m = model, AW = m.w, AH = m.h, f = m.face;
  const textH = nameStr ? Math.min(H * 0.06, W * 0.1) : 0, gap = nameStr ? H * 0.02 : 0;
  const room = horizon - H * (W > H ? 0.14 : 0.11);
  const scale = Math.min(W * 0.9 / AW, (room - textH - gap - H * 0.065) / AH);   // leave the hover margin so the name clears the skyline
  const pw = AW * scale, ph = AH * scale, spare = room - ph - gap - textH;
  let top = W > H ? spare - H * 0.04 : spare * 0.45; top = Math.max(top, H * 0.025);
  const left = (W - pw) / 2, blockH = ph + gap + textH;
  // spacing from the skin area
  let skinArea = 0; const { bust, skin } = m;
  for (let i = 0; i < AW * AH; i++) if (bust[i] && (skin[i] || inFace(i % AW, (i / AW) | 0))) skinArea++;
  sp = Math.max(5, Math.sqrt(skinArea * scale * scale / (7500 * 0.62 * clamp(pw / 900, 0.6, 1))));
  const rad = Math.max(1, Math.round(sp / scale * 0.4));
  dotR = Math.max(1.4, sp * 0.2);
  function inFace(x, y, k) { k = k || 1; const a = (x - f.cx) / (f.rx * k), b = (y - f.cy) / (f.ry * k); return a*a + b*b <= 1; }

  // spatial hash so drones never sit closer than a given distance
  const cs = sp * 0.5, grid = new Map(), key = (a, b) => (a + 2000) * 4096 + (b + 2000);
  const near = (u, v, dmin) => { const r = Math.ceil(dmin / cs), cx = Math.floor(u / cs), cy = Math.floor(v / cs);
    for (let a = cx - r; a <= cx + r; a++) for (let b = cy - r; b <= cy + r; b++) { const l = grid.get(key(a, b)); if (l) for (const q of l) if (Math.hypot(q[0] - u, q[1] - v) < dmin) return true; } return false; };
  const hashAdd = (u, v) => { const k = key(Math.floor(u / cs), Math.floor(v / cs)); (grid.get(k) || grid.set(k, []).get(k)).push([u, v]); };

  // integral image of brightness (17x17 local average for the face-clarity gaps)
  const II = new Float64Array((AW + 1) * (AH + 1));
  for (let y = 0; y < AH; y++) { let row = 0; for (let x = 0; x < AW; x++) { row += m.L[y * AW + x]; II[(y + 1) * (AW + 1) + x + 1] = II[y * (AW + 1) + x + 1] + row; } }
  const localAvg = (x, y) => { const x0 = clamp(x - 8, 0, AW - 1), x1 = clamp(x + 9, 1, AW), y0 = clamp(y - 8, 0, AH - 1), y1 = clamp(y + 9, 1, AH), s = AW + 1;
    return (II[y1 * s + x1] - II[y0 * s + x1] - II[y1 * s + x0] + II[y0 * s + x0]) / Math.max(1, (x1 - x0) * (y1 - y0)); };
  // average colour / darkness / skin share of a small patch of photo pixels
  const FL = m.FACE_L;
  function patch(x, y) {
    let sr = 0, sg = 0, sb = 0, sl = 0, n = 0, dk = 0, sk = 0, ew = 0;
    for (let j = -rad; j <= rad; j++) for (let i = -rad; i <= rad; i++) {
      const k = clamp(y + j, 0, AH - 1) * AW + clamp(x + i, 0, AW - 1), r = m.R[k], g = m.G[k], b = m.B[k], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      sr += r; sg += g; sb += b; sl += m.L[k]; n++;
      if (m.L[k] < FL * 0.38) dk++; if (skin[k]) sk++; if (m.L[k] > FL * 0.95 && mx - mn < 0.28 * mx) ew++;
    }
    return { r: sr / n, g: sg / n, b: sb / n, L: sl / n, dark: dk / n, skin: sk / n, white: ew > 0 };
  }
  const skinCol = (r, g, b, L) => { const c = tint(r, g, b), v = Math.min(1, 0.5 + 0.7 * Math.pow(Math.max(L, 0), 0.9)); return [c[0] * v, c[1] * v, c[2] * v]; };
  const lineCol = (r, g, b) => tint(r, g, b).map(v => v * 0.62 + 255 * 0.18);
  const headTop = m.top, headBot = f.cy + f.h * 0.5;
  const out = [];
  function add(u, v, col, extra) {           // u,v = local portrait pixels
    const y = v / scale, a = 0.12 + 0.88 * sm3(0, 1, (AH * 0.985 - y) / (AH * 0.2));
    const d = Object.assign({ tx: left + u, ty: top + v, u, v, col, a, eye: false, lid: false, sw: 0, side: 0 }, extra || {});
    out.push(d); return d;
  }
  function hairWeight(d, x, y, col) {         // hair sway: stronger further down the head and outside the face
    if (y > f.cy + f.h * 0.6 || y < headTop - 2) return;
    const dark = (0.299 * col[0] + 0.587 * col[1] + 0.114 * col[2]) < 150; if (!dark && m.L[Math.round(y) * AW + Math.round(x)] > 0.45) return;
    const wy = clamp((y - headTop) / Math.max(1, headBot - headTop), 0, 1), e = Math.hypot((x - f.cx) / f.rx, (y - f.cy) / f.ry);
    d.sw = wy * sm3(1, 1.5, e); d.side = x < f.cx ? -1 : 1;
  }

  // 1) silhouette: drones spaced along the REAL edge, colour taken 2.2*rad inside the edge
  const ccx = f.cx, ccy = (m.top + AH) / 2;
  const edge = m.edge.map(i => { const x = i % AW, y = (i / AW) | 0; return [x, y, Math.atan2(y - ccy, x - ccx)]; }).sort((a, b) => a[2] - b[2]);
  for (const [x, y] of edge) {
    if (y > f.cy - f.h * 0.25) continue;   // no outline on the sides / shoulders
    const u = x * scale, v = y * scale;
    if (near(u, v, 0.92 * sp)) continue;
    let ox = 0, oy = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const xx = x + i, yy = y + j; if (xx >= 0 && yy >= 0 && xx < AW && yy < AH && !m.subj[yy * AW + xx]) { ox += i; oy += j; } }
    let l = Math.hypot(ox, oy); if (!l) { ox = f.cx - x; oy = f.cy - y; l = Math.hypot(ox, oy) || 1; }
    const sx = clamp(Math.round(x - ox / l * 2.2 * rad), 0, AW - 1), sy = clamp(Math.round(y - oy / l * 2.2 * rad), 0, AH - 1);
    const p = patch(sx, sy), isSk = p.skin > 0.5;
    const col = isSk ? skinCol(p.r, p.g, p.b, p.L) : lineCol(p.r, p.g, p.b);
    const d = add(u, v, col); hashAdd(u, v); if (!isSk) hairWeight(d, x, y, col);
  }
  // 2) skin FILL: clean hex grid; gaps in the face draw eyes, brows, nostrils and smile
  const skinAvg = skinCol(m.avg[0], m.avg[1], m.avg[2], FL);
  const fTop = f.cy - f.h / 2, rowStep = sp * 0.866;
  for (let row = 0, v = 0; v < ph; row++, v = row * rowStep) {
    for (let u = (row & 1) ? sp / 2 : 0; u < pw; u += sp) {
      const x = Math.round(u / scale), y = Math.round(v / scale); if (x >= AW || y >= AH || !bust[y * AW + x]) continue;
      const face = inFace(x, y), p = patch(x, y);
      if (!face && p.skin <= 0.5) continue;
      if (near(u, v, 0.62 * sp)) continue;
      let eyeBand = false;
      if (face) {
        const mx = Math.max(p.r, p.g, p.b), mn = Math.min(p.r, p.g, p.b); let hue = 0;
        if (mx > mn) { const dd = mx - mn; hue = mx === p.r ? 60 * (((p.g - p.b) / dd + 6) % 6) : mx === p.g ? 60 * ((p.b - p.r) / dd + 2) : 60 * ((p.r - p.g) / dd + 4); }
        const lips = (hue < 15 || hue > 335) && mx > 0 && (mx - mn) / mx > 0.3;
        eyeBand = y > fTop + 0.12 * f.h && y < fTop + 0.5 * f.h;
        let gapSpot = (!lips && (p.dark > 0.45 || p.L < 0.72 * localAvg(x, y))) || p.L < FL * 0.5;
        if (gapSpot) { if (eyeBand && p.dark > 0.45) add(u, v, skinAvg, { lid: true }); continue; }   // hidden eyelid drone
      }
      const d = add(u, v, skinCol(p.r, p.g, p.b, p.L)); hashAdd(u, v);
      if (face && eyeBand && p.dark > 0 && p.white) d.eye = true;
    }
  }
  // 3) hair and clothes as LINES: strongest brightness gradients of non-skin bust pixels
  const bl = new Float32Array(AW * AH);
  for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += m.L[clamp(y + j, 0, AH - 1) * AW + clamp(x + i, 0, AW - 1)]; bl[y * AW + x] = s / 9; }
  const cand = [];
  for (let y = 1; y < AH - 1; y++) for (let x = 1; x < AW - 1; x++) { const i = y * AW + x; if (!bust[i] || skin[i] || inFace(x, y)) continue;
    cand.push([Math.hypot(bl[i + 1] - bl[i - 1], bl[i + AW] - bl[i - AW]), x, y]); }
  const cut = pct(cand.map(c => c[0]), 0.62);
  cand.filter(c => c[0] >= cut).sort((a, b) => b[0] - a[0]).forEach(([, x, y]) => {
    const u = x * scale, v = y * scale; if (near(u, v, 0.98 * sp)) return;
    const p = patch(x, y), col = lineCol(p.r, p.g, p.b), d = add(u, v, col); hashAdd(u, v); hairWeight(d, x, y, col);
  });

  // the name in single-stroke drone letters (never a filled font sampled on a grid)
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
    for (const p of kept) out.push({ tx: p[0], ty: p[1], u: 0, v: 0, col: [255, 196, 140], a: 1, eye: false, lid: false, sw: 0, side: 0, name: true });
  }

  // strings for drawing
  for (const d of out) { d.cs = rgbs(d.col); d.cs2 = toWhite(d.col); }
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
        box: { x0: left, y0: top, x1: left + pw, y1: top + blockH }, skinAvg, ptop: top + headTop * scale, pbot: top + headBot * scale };
}

// ======================================================================
// 5. THE SHOW (27 s loop)
// ======================================================================
const BLINKS = [1.2, 5.1, 5.45, 9.6, 13.4];
function blinkAmt(t) { const T = t % 15.5; for (const b of BLINKS) { const u = (T - b) / 0.26; if (u >= 0 && u <= 1) return Math.pow(Math.sin(Math.PI * u), 0.7); } return 0; }
const rotAt = t => 2 * Math.PI * (sstep((t - 1.5) / 6.5) + sstep((t - 19.6) / 6.5));
const Q = (t, t0, t1, d) => sstep(((t - t0) / (t1 - t0) - d) / (1 - d));
const G = { x: 0, y: 0, b: 1 }, P = { x: 0, y: 0 };

function globePt(d, rot) {             // spin about the vertical axis, with perspective
  const ca = Math.cos(rot), sa = Math.sin(rot), x = d.gx * ca + d.gz * sa, z = -d.gx * sa + d.gz * ca, p = 1 / (1.6 - z * 0.5);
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

function drawDrones(c, t) {
  if (!drones.length) return;
  const rot = rotAt(t), bl = blinkAmt(t), fade = 1 - sm3(26, 27, t), R = dotR, R2 = R * 0.58;
  for (let i = 0; i < drones.length; i++) {
    const d = drones[i]; let x, y, A; const Ap = d.lid ? bl : d.a;
    if (t < 1.2) { x = d.lx; y = d.ly; A = 0.5 * sstep((t - d.d * 2.5) / 0.5); }
    else if (t < 4) { const q = Q(t, 1.2, 4, d.d); globePt(d, rot); x = lerp(d.lx, G.x, q); y = lerp(d.ly, G.y, q); A = lerp(0.5, G.b, q); }
    else if (t < 4.8) { globePt(d, rot); x = G.x; y = G.y; A = G.b; }
    else if (t < 8.3) { const q = Q(t, 4.8, 8.3, d.d); globePt(d, rot); const gx = G.x, gy = G.y, gb = G.b; portraitPt(d, t); x = lerp(gx, P.x, q); y = lerp(gy, P.y, q); A = lerp(gb, Ap, q); }
    else if (t < 19.3) { portraitPt(d, t); x = P.x; y = P.y; A = Ap; }
    else if (t < 22.8) { const q = Q(t, 19.3, 22.8, d.d); globePt(d, rot); portraitPt(d, t); x = lerp(P.x, G.x, q); y = lerp(P.y, G.y, q); A = lerp(Ap, G.b, q); }
    else if (t < 26.2) { const q = Q(t, 22.8, 26.2, d.d); globePt(d, rot); x = lerp(G.x, d.lx, q); y = lerp(G.y, d.ly, q); A = lerp(G.b, 0.5, q); }
    else { x = d.lx; y = d.ly; A = 0.5; }
    A *= fade; if (A < 0.01) continue;
    let fs = d.cs, fs2 = d.cs2;
    if (d.eye && bl > 0.001) { const cc = [lerp(d.col[0], L.skinAvg[0], bl), lerp(d.col[1], L.skinAvg[1], bl), lerp(d.col[2], L.skinAvg[2], bl)]; fs = rgbs(cc); fs2 = toWhite(cc); }
    if (d.lid) { fs = d.cs; fs2 = d.cs2; }
    c.globalAlpha = A;
    c.fillStyle = fs; c.beginPath(); c.arc(x, y, R, 0, 6.2832); c.fill();      // solid vector dot
    c.fillStyle = fs2; c.beginPath(); c.arc(x, y, R2, 0, 6.2832); c.fill();    // brighter centre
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
  const t = ((now - tStart) / 1000) % LOOP;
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
  makeSkyline(); drones = []; L = {};
  if (model) makeDrones();
  fxLive = newFx();
}
function loadPhoto(src, keepName) {
  const img = new Image(); if (!/^data:|^blob:/.test(src)) img.crossOrigin = 'anonymous';
  img.onload = () => {
    try { model = readPhoto(img); $('welcome').classList.remove('show'); build(); tStart = performance.now(); }
    catch (e) { console.warn('Could not read this photo:', e); showWelcome(); }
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
let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { build(); }, 120); });
updateSoundIcon();

// start: ?photo= beats the embedded photo; no photo -> welcome screen
const src = qs.get('photo') || window.PHOTO_SRC;
build();
if (src) loadPhoto(src); else showWelcome();
requestAnimationFrame(frame);
})();
