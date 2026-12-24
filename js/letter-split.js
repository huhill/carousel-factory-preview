// 타이포그래피 글자 그림을 글자별로 나누고(자동 묶기), 글자마다 옮긴 자리로 다시 그림. 모두 브라우저 안에서 무료로 처리
//  - 나눈 결과(어느 자리가 몇 번째 글자인지)는 작은 지도로 작품에 저장 → 앱이 바뀌어도 만든 배치는 그대로
//  - 글자마다 [크기, 회전, 가로, 세로] 변환 하나. 거리의 단위는 글자 그림의 폭

import { paintedLettering, piecesOf } from './letter-paint.js?v=20261224163159';

const SIDE = 480;      // 묶기를 계산하는 크기 (긴 변)
const DARK = 95;       // 이보다 어두우면 테두리로 봄
export const STILL = [1, 0, 0, 0];

const sizeOf = (img) => [img.naturalWidth || img.width, img.naturalHeight || img.height];
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };

// ── 저장 형식 ───────────────────────────────────

/** 지도 → 짧은 글자열: '번호:길이.' 반복 (36진수) */
function pack(map) {
  const out = [];
  for (let i = 0; i < map.length;) {
    let j = i;
    while (j < map.length && map[j] === map[i]) j++;
    out.push(`${map[i].toString(36)}:${(j - i).toString(36)}`);
    i = j;
  }
  return out.join('.');
}
const unpacked = new Map();
function unpack({ w, h, map }) {
  if (unpacked.has(map)) return unpacked.get(map);
  const out = new Uint8Array(w * h);
  let at = 0;
  for (const run of map.split('.')) {
    const [v, n] = run.split(':').map((s) => parseInt(s, 36));
    out.fill(v, at, at += n);
  }
  if (unpacked.size > 20) unpacked.clear();
  unpacked.set(map, out);
  return out;
}

let checked = ''; // 그릴 때마다 다시 살피지 않게, 마지막으로 확인한 지도
/** 저장된 값 → 올바른 나눔. 아니면 null */
export function normalizeSplit(s) {
  if (!s || typeof s.map !== 'string' || s.map.length > 200000 || !/^[0-9a-z:.]+$/.test(s.map)) return null;
  const ok = (v) => Number.isInteger(v) && v > 0 && v <= SIDE;
  if (!ok(s.w) || !ok(s.h) || !Array.isArray(s.lines) || !s.lines.every((l) => typeof l === 'string')) return null;
  const n = countOf(s.lines);
  if (!n || n > 99) return null;
  const key = `${s.w},${s.h},${n},${s.map}`;
  let total = key === checked ? s.w * s.h : 0;
  if (!total) for (const run of s.map.split('.')) {
    const [v, len] = run.split(':').map((t) => parseInt(t, 36));
    if (!(v >= 0 && v <= n && len > 0)) return null;
    total += len;
  }
  if (total !== s.w * s.h) return null;
  checked = key;
  const lim = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const moves = Array.from({ length: n }, (_, i) => {
    const m = s.moves?.[i];
    return Array.isArray(m) && m.length === 4 && m.every(Number.isFinite) ? [lim(m[0], 0.1, 6), lim(m[1], -100, 100), lim(m[2], -10, 10), lim(m[3], -10, 10)] : STILL;
  });
  return { w: s.w, h: s.h, lines: [...s.lines], map: s.map, moves };
}

const bareLine = (l) => [...l].filter((c) => /\S/.test(c));
const countOf = (lines) => lines.reduce((n, l) => n + bareLine(l).length, 0);
export const isMoved = (split) => Boolean(split?.moves.some((m) => m[0] !== 1 || m[1] || m[2] || m[3]));

/** 함께 움직일 글자 번호들. unit = char | word | line */
export function unitOf(split, letter, unit) {
  if (unit === 'char') return [letter];
  let n = 0;
  for (const line of split.lines) {
    const parts = unit === 'line' ? [line] : line.split(/\s+/).filter(Boolean);
    for (const p of parts) {
      const len = bareLine(p).length;
      if (letter <= n + len) return Array.from({ length: len }, (_, i) => n + i + 1);
      n += len;
    }
  }
  return [letter];
}

// ── 자동 묶기 ───────────────────────────────────

/** 위→아래로 획을 가장 덜 자르는 길. c = 줄마다의 자르는 값 */
function seams(c, w, h, bend) {
  const run = (flip) => {
    const d = new Float32Array(w * h);
    const p = new Int8Array(w * h);
    for (let y = 0; y < h; y++) {
      const src = (flip ? h - 1 - y : y) * w;
      for (let x = 0; x < w; x++) {
        const v = c[src + x];
        if (!y) { d[x] = v; continue; }
        const up = (y - 1) * w + x;
        let best = d[up];
        let step = 0;
        if (x && d[up - 1] + bend < best) { best = d[up - 1] + bend; step = -1; }
        if (x < w - 1 && d[up + 1] + bend < best) { best = d[up + 1] + bend; step = 1; }
        d[y * w + x] = v + best;
        p[y * w + x] = step;
      }
    }
    return { d, p };
  };
  const down = run(false);
  const up = run(true);
  const mid = h >> 1;
  const cost = new Float32Array(w);
  for (let x = 0; x < w; x++) cost[x] = down.d[mid * w + x] + up.d[(h - 1 - mid) * w + x] - c[mid * w + x];
  const trace = (x) => {
    const t = new Int32Array(h);
    t[mid] = x;
    for (let y = mid; y > 0; y--) t[y - 1] = t[y] + down.p[y * w + t[y]];
    for (let y = mid; y < h - 1; y++) t[y + 1] = t[y] + up.p[(h - 1 - y) * w + t[y]];
    return t;
  };
  return { cost, trace };
}

/** 이어진 덩어리에 번호 (label 이 있으면 그 값이 같은 곳끼리만) */
function components(mask, w, h, label = null) {
  const id = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  const list = [];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || id[s]) continue;
    const c = { x0: w, x1: 0, y0: h, y1: 0, n: 0 };
    list.push(c);
    let end = 0;
    stack[end++] = s;
    id[s] = list.length;
    while (end) {
      const p = stack[--end];
      const x = p % w;
      const y = (p - x) / w;
      c.n += 1;
      if (x < c.x0) c.x0 = x;
      if (x >= c.x1) c.x1 = x + 1;
      if (y < c.y0) c.y0 = y;
      if (y >= c.y1) c.y1 = y + 1;
      for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q >= 0 && q < mask.length && mask[q] && !id[q] && (!label || label[q] === label[p])) { id[q] = list.length; stack[end++] = q; }
      }
    }
  }
  return { id, list };
}

/** 거의 한 글자 안에 든 덩어리는 통째로 그 글자에 */
function snap(lab, comp, n) {
  const votes = comp.list.map(() => new Map());
  for (let p = 0; p < lab.length; p++) if (comp.id[p]) { const v = votes[comp.id[p] - 1]; v.set(lab[p], (v.get(lab[p]) ?? 0) + 1); }
  const to = votes.map((v, i) => { const [k, c] = [...v].sort((a, b) => b[1] - a[1])[0]; return c >= 0.78 * comp.list[i].n ? k : -1; });
  for (let p = 0; p < lab.length; p++) if (comp.id[p] && to[comp.id[p] - 1] >= 0) lab[p] = to[comp.id[p] - 1];
  return lab;
}

/** 줄 나누는 방법 후보 (값이 싼 순으로 7개까지) */
function lineCuts(fill, dark, w, h, texts) {
  const n = texts.length;
  if (n === 1) return [{ score: 0, lab: new Uint8Array(w * h) }];
  const count = texts.map((t) => bareLine(t).length);
  const c = new Float32Array(w * h); // 눕혀서 계산 (x 와 y 를 바꿈)
  const acc = new Float64Array(h + 1);
  let y0 = -1; let y1 = 0;
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let x = 0; x < w; x++) { const p = y * w + x; sum += fill[p]; c[x * h + y] = fill[p] + dark[p] * 0.12; }
    acc[y + 1] = acc[y] + sum;
    if (sum) { if (y0 < 0) y0 = y; y1 = y; }
  }
  const { cost, trace } = seams(c, h, w, 0.03);
  const span = y1 - y0;
  const low = Math.min(0.13, 0.6 / n) * span;
  const step = n < 5 ? 2 : n < 6 ? 5 : 8;
  const all = [];
  const score = (cut) => {
    const e = [y0, ...cut, y1];
    const u = count.map((k, i) => Math.log(Math.max(1, acc[e[i + 1]] - acc[e[i]]) / k));
    const m = u.reduce((a, b) => a + b) / n;
    all.push([cut.reduce((a, y) => a + cost[y], 0) + 1.2 * u.reduce((a, b) => a + (b - m) ** 2, 0), cut]);
  };
  const go = (from, cut) => {
    const left = n - 1 - cut.length;
    if (!left) return score(cut);
    for (let y = from; y <= y1 - low * left; y += step) go(y + low, [...cut, Math.round(y)]);
  };
  go(y0 + low, []);
  all.sort((a, b) => a[0] - b[0]);
  const kept = [];
  for (const [s, cut] of all) {
    if (!kept.every((k) => k.cut.some((y, i) => Math.abs(y - cut[i]) > span * 0.06))) continue;
    const lab = new Uint8Array(w * h);
    for (const y of cut) { const t = trace(y); for (let p = 0; p < lab.length; p++) if (Math.floor(p / w) > t[p % w]) lab[p] += 1; }
    kept.push({ score: s, cut, lab });
    if (kept.length >= 7) break;
  }
  return kept;
}

/** 한글 모양으로 어림한 글자의 폭 비율 */
function ratioOf(ch) {
  const n = ch.charCodeAt(0) - 0xAC00;
  if (n < 0 || n >= 11172) return /[0-9!?.,'"]/.test(ch) ? 0.55 : 0.8;
  const v = Math.floor((n % 588) / 28);
  const fin = n % 28;
  if ([8, 12, 13, 17, 18].includes(v)) return fin ? 0.95 : 1.05; // ㅗㅛㅜㅠㅡ
  return fin ? 1 : [1, 3, 5, 7, 10, 15].includes(v) ? 1.2 : 1.1;
}
const isHangul = (ch) => /[가-힣]/.test(ch);
/** 왼쪽이 세로 획으로 시작하는 첫소리 (ㄴㄷㄸㄹㅁㅂㅃㅌ) */
const startsBar = (ch) => [2, 3, 4, 5, 6, 7, 8, 16].includes(Math.floor((ch.charCodeAt(0) - 0xAC00) / 588));

/** 한 줄 → 글자들. 자르는 값, 글자 폭, '모음 기둥으로 시작하면 이상함'을 함께 봄 */
function cutLine(fill, dark, w, h, text, comp) {
  let x0 = w; let x1 = 0; let y0 = h; let y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (fill[y * w + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = y + 1; }
  const W = x1 - x0;
  const H = y1 - y0;
  const c = new Float32Array(W * H);
  const col = new Float64Array(W + 1); // 앞에서부터 쌓은 획의 넓이
  const top = new Int32Array(W).fill(H);
  const bot = new Int32Array(W);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = (y + y0) * w + x + x0;
    c[y * W + x] = fill[p] + dark[p] * 0.08;
    if (fill[p]) { col[x + 1] += 1; if (top[x] === H) top[x] = y; bot[x] = y + 1; }
  }
  const { cost, trace } = seams(c, W, H, 0.05);
  const first = new Int32Array(W + 1).fill(W);
  const last = new Int32Array(W + 1);
  for (let x = W - 1; x >= 0; x--) first[x] = col[x + 1] ? x : first[x + 1];
  for (let x = 1; x <= W; x++) last[x] = col[x] ? x : last[x - 1];
  for (let x = 0; x < W; x++) col[x + 1] += col[x];

  const chars = bareLine(text);
  const N = chars.length;
  const spaces = new Set();
  { let n = 0; for (const word of text.split(/\s+/).filter(Boolean)) { n += word.length; spaces.add(n); } }

  // 잘린 자리에서 처음 만나는 덩어리가 모음 기둥(길쭉하고 키가 큼)인지
  const parts = [];
  { const seen = new Map();
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const p = y * w + x;
      if (!fill[p]) continue;
      const k = comp.id[p];
      const b = seen.get(k) ?? { x0: W, x1: 0, y0: H, y1: 0, n: 0 };
      b.x0 = Math.min(b.x0, x - x0); b.x1 = Math.max(b.x1, x - x0 + 1); b.y0 = Math.min(b.y0, y - y0); b.y1 = Math.max(b.y1, y - y0 + 1); b.n += 1;
      seen.set(k, b);
    }
    parts.push(...[...seen.values()].filter((b) => b.n > 12).sort((a, b) => a.x0 - b.x0));
  }
  const bar = new Uint8Array(W + 1);
  for (let i = 1; i < W; i++) {
    const a = parts.find((b) => (b.x0 + b.x1) / 2 >= i);
    if (!a) continue;
    const wd = a.x1 - a.x0;
    const ht = a.y1 - a.y0;
    const near = Math.max(...parts.filter((b) => b.x0 < a.x1 + H * 0.9 && b.x1 > a.x0 - H * 0.9).map((b) => b.y1 - b.y0));
    if (wd < 0.62 * ht && ht > 0.62 * near && ht > 0.45 * H && a.n > 0.3 * wd * ht) bar[i] = 2;
  }
  // 옆 글자와 붙어 한 덩어리가 된 기둥도 찾게, 칸마다 이어진 세로 획의 길이로 한 번 더
  const tall = new Int32Array(W);
  for (let x = 0; x < W; x++) for (let y = 0, run = 0; y < H; y++) { run = fill[(y + y0) * w + x + x0] ? run + 1 : 0; if (run > tall[x]) tall[x] = run; }
  for (let i = 1; i < W; i++) {
    const f = first[i];
    if (bar[i] || f >= W) continue;
    let t = H; let b = 0;
    for (let x = Math.max(0, Math.round(i - H * 0.6)); x < Math.min(W, i + H * 0.8); x++) { t = Math.min(t, top[x]); b = Math.max(b, bot[x]); }
    const seen = (from, to, test) => { for (let x = Math.round(from); x < Math.min(W, to); x++) if (test(tall[x])) return true; return false; };
    if (seen(f, f + H * 0.12, (v) => v > 0.66 * (b - t)) && seen(f + H * 0.1, f + H * 0.45, (v) => v < 0.35 * (b - t))) bar[i] = 1;
  }
  const slack = Math.round(H * 0.06); // 기운 글자는 자르는 길이 획 끝을 조금 물고 지나감
  const open = new Float64Array(W);
  for (let x = 0; x < W; x++) for (let d = 1; d < 14; d++) if (cost[Math.max(0, x - d)] < 1 && cost[Math.min(W - 1, x + d)] < 1) open[x] += 1;

  // 구간마다 폭/높이와 넓이의 어긋남을 미리 계산
  const S = W + 1;
  const shape = new Float32Array(S * S);
  const area = new Float32Array(S * S);
  const mean = col[W] / N;
  for (let i = 0; i < W; i++) {
    let t = H; let b = 0;
    for (let j = i + 1; j <= W; j++) {
      t = Math.min(t, top[j - 1]); b = Math.max(b, bot[j - 1]);
      shape[i * S + j] = Math.log(Math.max(1, last[j] - first[i]) / Math.max(1, b - t));
      area[i * S + j] = 0.42 * Math.log(Math.max(1, col[j] - col[i]) / mean) ** 2;
    }
  }
  let best = null;
  for (let r = 0.38; r < 1.3; r += 0.04) {
    let d = new Float64Array(S).fill(1e9);
    d[0] = 0;
    const from = [];
    for (let n = 1; n <= N; n++) {
      const want = Math.log(r * ratioOf(chars[n - 1]));
      const odd = n > 1 && isHangul(chars[n - 1]) ? (startsBar(chars[n - 1]) ? [0, 1.2, 2.5] : [0, 3, 4]) : [0, 0, 0];
      const next = new Float64Array(S).fill(1e9);
      const p = new Int32Array(S);
      for (let i = 0; i < W; i++) {
        if (d[i] >= 1e9) continue;
        const base = d[i] + (n > 1 ? cost[i] * 0.5 + (spaces.has(n - 1) ? -0.12 : 0.04) * open[i] : 0) + odd[bar[i]]
          + (n > 1 && !spaces.has(n - 1) ? 6 * Math.max(0, (first[Math.min(W, i + slack)] - last[i]) / H - 0.15) : 0); // 띄어쓰기도 아닌데 멀리 떨어짐
        for (let j = n === N ? Math.max(W, i + 6) : i + 6; j <= W; j++) {
          const v = base + area[i * S + j] + 3 * (shape[i * S + j] - want) ** 2;
          if (v < next[j]) { next[j] = v; p[j] = i; }
        }
      }
      from.push(p);
      d = next;
    }
    if (!best || d[W] < best.score) {
      const cuts = [];
      for (let n = N, x = W; n > 1; n--) { x = from[n - 1][x]; cuts.push(x); }
      best = { score: d[W], cuts };
    }
  }
  const lab = new Uint8Array(w * h);
  for (const x of best.cuts) {
    const t = trace(Math.min(x, W - 1));
    for (let y = 0; y < H; y++) for (let q = t[y]; q < W; q++) lab[(y + y0) * w + q + x0] += 1;
  }
  return { score: best.score, lab };
}

/** 번호 없는 자리를 가장 가까운 번호로 (ink 안에서만) */
function flood(lab, ink, w) {
  const queue = new Int32Array(lab.length);
  let end = 0;
  for (let p = 0; p < lab.length; p++) if (lab[p]) queue[end++] = p;
  for (let at = 0; at < end; at++) {
    const p = queue[at];
    const x = p % w;
    for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
      if (q >= 0 && q < lab.length && ink[q] && !lab[q]) { lab[q] = lab[p]; queue[end++] = q; }
    }
  }
  return lab;
}

/** 획(fill)과 검은 테두리(dark) 가르기. 글자 자체가 어두우면 모두 획 */
function masksOf(px) {
  const n = px.length / 4;
  const fill = new Uint8Array(n);
  const dark = new Uint8Array(n);
  let a = 0; let b = 0;
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    if (px[i + 3] < 128) continue;
    if (Math.max(px[i], px[i + 1], px[i + 2]) < DARK) { dark[p] = 1; b++; } else { fill[p] = 1; a++; }
  }
  if (a < (a + b) * 0.25) for (let p = 0; p < n; p++) { fill[p] |= dark[p]; dark[p] = 0; }
  return { fill, dark };
}

/**
 * 글자 그림 → 글자별 나눔 (1초쯤 걸림)
 * @param {string[]} lines 그림에 쓴 글을 줄마다
 * @returns {object|null} 작품에 저장하는 값 (typo.split)
 */
export function splitLettering(img, lines) {
  const texts = lines.map((l) => l.trim()).filter(Boolean);
  const total = countOf(texts);
  if (!total || total > 99) return null;
  const [W, H] = sizeOf(img);
  const k = SIDE / Math.max(W, H);
  const w = Math.max(8, Math.round(W * k));
  const h = Math.max(8, Math.round(H * k));
  const c = canvasOf(w, h);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, w, h);
  const { fill, dark } = masksOf(g.getImageData(0, 0, w, h).data);
  const comp = components(fill, w, h);
  let win = null;
  for (const cand of lineCuts(fill, dark, w, h, texts)) {
    snap(cand.lab, comp);
    const lab = new Uint8Array(w * h);
    let score = cand.score;
    let n = 0;
    for (const [j, text] of texts.entries()) {
      const part = fill.map((v, p) => (v && cand.lab[p] === j ? 1 : 0));
      if (part.reduce((a, b) => a + b, 0) < 50) { score = Infinity; break; }
      const one = cutLine(part, dark, w, h, text, comp);
      score += one.score;
      for (let p = 0; p < lab.length; p++) if (part[p]) lab[p] = one.lab[p] + n + 1;
      n += bareLine(text).length;
      if (win && score >= win.score) break;
    }
    if (score < Infinity && (!win || score < win.score)) win = { score, lab };
  }
  if (!win) return null;
  snap(win.lab, comp);
  const ink = fill.map((v, p) => v | dark[p]);
  return { w, h, lines: texts, map: pack(flood(win.lab, ink, w)), moves: Array.from({ length: total }, () => STILL) };
}

// ── 그림 크기의 지도 ─────────────────────────────

const fulls = new WeakMap();
/** 글자 그림의 픽셀마다 글자 번호 + 획인지 + 테두리 정보. 같은 나눔이면 한 번만 계산 */
function fullOf(img, split) {
  const had = fulls.get(img);
  if (had?.map === split.map) return had;
  const small = unpack(split);
  const { w, h, colors, piece, list, order, ink } = piecesOf(img);
  const isDark = colors.map((c) => Math.max(...c) < DARK);
  let bright = 0; let all = 0;
  list.forEach((p) => { const n = p.end - p.from; all += n; if (!isDark[p.tone]) bright += n; });
  if (bright < all * 0.25) isDark.fill(false);
  const lab = new Uint8Array(w * h);
  const fill = new Uint8Array(w * h);
  const at = (p) => small[Math.min(split.h - 1, Math.floor((Math.floor(p / w) * split.h) / h)) * split.w + Math.min(split.w - 1, Math.floor(((p % w) * split.w) / w))];
  for (const one of list) {
    if (isDark[one.tone]) continue;
    const votes = new Uint32Array(256);
    for (let i = one.from; i < one.end; i++) votes[at(order[i])] += 1;
    votes[0] = 0;
    let top = 1;
    let sum = 0;
    for (let v = 1; v < 256; v++) { sum += votes[v]; if (votes[v] > votes[top]) top = v; }
    const whole = votes[top] >= sum * 0.78; // 이웃 글자와 맞닿은 가장자리의 부스러기는 버림
    for (let i = one.from; i < one.end; i++) { fill[order[i]] = 1; lab[order[i]] = !sum ? 0 : whole ? top : at(order[i]); }
  }
  flood(lab, ink, w);
  // 이웃 글자의 획이 검은 테두리로 이어져 있으면(통통 등) 떼어 낼 때 테두리를 새로 그려야 함
  const dark = new Uint8Array(w * h);
  let edge = 0;
  for (const one of list) if (isDark[one.tone]) for (let i = one.from; i < one.end; i++) dark[order[i]] = 1;
  const touch = new Set();
  for (let p = 1; p < lab.length; p++) {
    if (!lab[p]) continue;
    for (const q of [p % w ? p - 1 : p, p >= w ? p - w : p]) if (lab[q] && lab[q] !== lab[p] && (dark[p] || dark[q])) { edge += 1; touch.add(lab[p]); touch.add(lab[q]); }
  }
  let line = 0;
  if (touch.size > countOf(split.lines) * 0.3 && edge > 20) {
    // 테두리 굵기 = 바깥 가장자리에서 획까지의 거리(가운뎃값)
    const far = distance(fill, w, h);
    const rim = [];
    for (let p = w + 1; p < ink.length - w - 1; p += 3) if (dark[p] && !(ink[p - 1] && ink[p + 1] && ink[p - w] && ink[p + w])) rim.push(far[p]);
    rim.sort((a, b) => a - b);
    line = rim.length ? Math.max(2, rim[rim.length >> 1]) : 0;
  }
  const out = { map: split.map, w, h, lab, fill, dark, line, parts: new Map() };
  fulls.set(img, out);
  return out;
}

/** 켜진 픽셀까지의 거리 (정확한 유클리드 거리) */
function distance(on, w, h) {
  const INF = 1e9;
  const g = new Float32Array(w * h);
  for (let x = 0; x < w; x++) {
    let d = INF;
    for (let y = 0; y < h; y++) { const p = y * w + x; d = on[p] ? 0 : d + 1; g[p] = d; }
    d = INF;
    for (let y = h - 1; y >= 0; y--) { const p = y * w + x; d = on[p] ? 0 : d + 1; if (d < g[p]) g[p] = d; }
  }
  const v = new Int32Array(w);
  const z = new Float64Array(w + 1);
  const row = new Float64Array(w);
  for (let y = 0; y < h; y++) {
    const s = y * w;
    for (let x = 0; x < w; x++) row[x] = Math.min(INF, g[s + x] ** 2);
    let k = 0;
    v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < w; q++) {
      let t;
      do { t = (row[q] + q * q - row[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); } while (t <= z[k] && --k >= 0);
      k += 1; v[k] = q; z[k] = t; z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < w; q++) { while (z[k + 1] < q) k += 1; g[s + q] = Math.sqrt((q - v[k]) ** 2 + row[v[k]]); }
  }
  return g;
}

/**
 * 글자 몇 개만 오려낸 그림. under = 뒤에 까는 테두리(새로 그릴 때만), top = 글자
 * @returns {{top:HTMLCanvasElement, under:HTMLCanvasElement|null, x:number, y:number}|null}
 */
function partOf(img, split, letters, src, srcKey) {
  const full = fullOf(img, split);
  const key = `${letters.join(',')}|${srcKey}`;
  if (full.parts.has(key)) return full.parts.get(key);
  const { w, h, lab, fill, dark, line } = full;
  const want = new Uint8Array(256);
  letters.forEach((n) => { want[n] = 1; });
  let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
  for (let p = 0; p < lab.length; p++) if (want[lab[p]]) { const x = p % w; const y = (p - x) / w; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = y; }
  let out = null;
  if (x1 >= 0) {
    const pad = Math.ceil(line * 3) + 2;
    x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    const cw = x1 - x0 + 1;
    const ch = y1 - y0 + 1;
    const top = canvasOf(cw, ch);
    const g = top.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, -x0, -y0);
    const data = g.getImageData(0, 0, cw, ch);
    const px = data.data;
    const mine = new Uint8Array(cw * ch);
    const solid = new Uint8Array(cw * ch);
    const was = new Uint8Array(cw * ch); // 처음 그림에서 검었던 곳
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const [sx, sy] = [x + x0, y + y0];
      if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
      const p = sy * w + sx;
      was[y * cw + x] = dark[p];
      if (want[lab[p]]) { mine[y * cw + x] = 1; if (fill[p]) solid[y * cw + x] = 1; }
    }
    let under = null;
    if (!line) {
      for (let i = 0; i < mine.length; i++) if (!mine[i]) px[i * 4 + 3] = 0;
    } else {
      const ink = outlineColor(full, src);
      const far = distance(solid, cw, ch);
      // 테두리: 획에서 굵기만큼 넓힘. 획 사이 좁은 틈은 처음에 검게 메워져 있던 곳만 메움 (넓혔다가 도로 줄이기)
      const wide = far.map((d) => (d <= line * 2.2 ? 0 : 1));
      const back = distance(wide, cw, ch);
      const thin = Math.min(line, Math.max(4, line * 0.3)); // 다른 글자 위에 겹쳤을 때 보이는 테두리
      under = canvasOf(cw, ch);
      const ug = under.getContext('2d');
      const ud = ug.createImageData(cw, ch);
      const near = (d, r) => Math.min(1, Math.max(0, r + 0.5 - d));
      for (let i = 0, j = 0; i < mine.length; i++, j += 4) {
        const a = Math.max(near(far[i], line), was[i] ? Math.min(1, Math.max(0, back[i] - line * 1.2 + 0.5)) : 0);
        ud.data[j] = ink[0]; ud.data[j + 1] = ink[1]; ud.data[j + 2] = ink[2]; ud.data[j + 3] = Math.round(a * 255);
        // 글자 쪽은 획 + 얇은 테두리. 획 안의 검은 그림(눈·시계바늘)은 뒤의 테두리가 비쳐 보임
        const t = near(far[i], thin);
        if (!t) px[j + 3] = 0;
        else if (!mine[i] || px[j + 3] < 255) { px[j] = ink[0]; px[j + 1] = ink[1]; px[j + 2] = ink[2]; px[j + 3] = Math.round(t * 255); }
        else px[j + 3] = Math.round(t * 255);
      }
      ug.putImageData(ud, 0, 0);
    }
    g.putImageData(data, 0, 0);
    out = { top, under, x: x0, y: y0 };
  }
  if (full.parts.size > 60) full.parts.clear();
  full.parts.set(key, out);
  return out;
}

/** 지금 테두리 색 (칠했으면 칠한 색) */
function outlineColor(full, src) {
  const g = canvasOf(full.w, full.h).getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0);
  const px = g.getImageData(0, 0, full.w, full.h).data;
  const list = [[], [], []];
  for (let p = 0; p < full.dark.length; p += 37) if (full.dark[p]) list.forEach((l, k) => l.push(px[p * 4 + k]));
  return list.map((l) => l.sort((a, b) => a - b)[l.length >> 1] ?? 0);
}

// ── 그리기·누르기 ────────────────────────────────

/** 같은 변환을 쓰는 글자끼리 모음 (안 움직인 글자 먼저 = 뒤에 그려짐) */
function groupsOf(split) {
  const groups = new Map();
  split.moves.forEach((m, i) => {
    const key = m.map((v) => v.toFixed(5)).join();
    if (!groups.has(key)) groups.set(key, { m, letters: [] });
    groups.get(key).letters.push(i + 1);
  });
  const still = STILL.map((v) => v.toFixed(5)).join();
  return [...groups].sort((a, b) => (b[0] === still) - (a[0] === still)).map(([, g]) => g);
}

/** 옮긴 글자 그림을 상자 자리에 그림 */
export function drawSplit(ctx, img, split, box, paint, white) {
  const src = paintedLettering(img, paint, white);
  const srcKey = `${white}|${paint.join('|')}`;
  const [w] = sizeOf(img);
  const groups = groupsOf(split).map((g) => ({ ...g, part: partOf(img, split, g.letters, src, srcKey) })).filter((g) => g.part);
  const put = (g, c) => {
    const [z, rot, tx, ty] = g.m;
    ctx.save();
    ctx.translate(box.x, box.y);
    ctx.scale(box.w / w, box.w / w);
    ctx.translate(tx * w, ty * w);
    ctx.rotate(rot);
    ctx.scale(z, z);
    ctx.drawImage(c, g.part.x, g.part.y);
    ctx.restore();
  };
  groups.forEach((g) => { if (g.part.under) put(g, g.part.under); });
  groups.forEach((g) => put(g, g.part.top));
}

/** 글자마다 다른 색으로 (묶음 고치기 화면) */
export function drawGroups(ctx, img, split, box) {
  const { w, h, lab, fill } = fullOf(img, split);
  const c = canvasOf(w, h);
  const g = c.getContext('2d');
  const data = g.createImageData(w, h);
  const colors = split.moves.map((_, i) => { // 이웃끼리 색이 크게 다르게
    const hue = (i * 137.5) % 360;
    const f = (n) => { const k = (n + hue / 30) % 12; return Math.round(255 * ((i % 2 ? 0.62 : 0.48) - 0.38 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  });
  for (let p = 0, j = 0; p < lab.length; p++, j += 4) if (fill[p] && lab[p]) { const k = colors[lab[p] - 1]; data.data[j] = k[0]; data.data[j + 1] = k[1]; data.data[j + 2] = k[2]; data.data[j + 3] = 235; }
  g.putImageData(data, 0, 0);
  for (const { m: [z, rot, tx, ty], letters } of groupsOf(split)) {
    const one = canvasOf(w, h);
    const og = one.getContext('2d');
    og.drawImage(c, 0, 0);
    if (letters.length < split.moves.length) {
      const d = og.getImageData(0, 0, w, h);
      const want = new Set(letters);
      for (let p = 0; p < lab.length; p++) if (!want.has(lab[p])) d.data[p * 4 + 3] = 0;
      og.putImageData(d, 0, 0);
    }
    ctx.save();
    ctx.translate(box.x, box.y);
    ctx.scale(box.w / w, box.w / w);
    ctx.translate(tx * w, ty * w);
    ctx.rotate(rot);
    ctx.scale(z, z);
    ctx.drawImage(one, 0, 0);
    ctx.restore();
  }
}

const apply = ([z, rot, tx, ty], x, y) => [tx + z * (x * Math.cos(rot) - y * Math.sin(rot)), ty + z * (x * Math.sin(rot) + y * Math.cos(rot))];
const undo = ([z, rot, tx, ty], x, y) => { const [a, b] = [(x - tx) / z, (y - ty) / z]; return [a * Math.cos(rot) + b * Math.sin(rot), b * Math.cos(rot) - a * Math.sin(rot)]; };

const boxes = new Map();
/** 글자마다 처음 자리의 범위 (그림 폭 단위) */
function letterBoxes(split) {
  if (boxes.has(split.map)) return boxes.get(split.map);
  const map = unpack(split);
  const list = split.moves.map(() => null);
  for (let p = 0; p < map.length; p++) {
    if (!map[p]) continue;
    const x = p % split.w;
    const y = (p - x) / split.w;
    const b = list[map[p] - 1] ??= [x, y, x + 1, y + 1];
    b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x + 1); b[3] = Math.max(b[3], y + 1);
  }
  const out = list.map((b) => b && b.map((v) => v / split.w));
  if (boxes.size > 20) boxes.clear();
  boxes.set(split.map, out);
  return out;
}

/** 고른 글자들을 감싸는 상자 { cx, cy, w, h, rot } (그림 폭 단위). 모두 같은 각도면 상자도 기울임 */
export function boundsOf(split, letters = split.moves.map((_, i) => i + 1)) {
  const all = letterBoxes(split);
  const used = letters.filter((n) => all[n - 1]);
  if (!used.length) return null;
  const r0 = split.moves[used[0] - 1][1];
  const rot = used.every((n) => Math.abs(split.moves[n - 1][1] - r0) < 1e-4) ? r0 : 0;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const n of used) {
    const [a, b, c, d] = all[n - 1];
    for (const [x, y] of [[a, b], [c, b], [a, d], [c, d]]) {
      const [px, py] = undo([1, rot, 0, 0], ...apply(split.moves[n - 1], x, y));
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
  }
  const [cx, cy] = apply([1, rot, 0, 0], (x0 + x1) / 2, (y0 + y1) / 2);
  return { cx, cy, w: x1 - x0, h: y1 - y0, rot };
}

/** 옮긴 글자까지 포함한 카드 위 범위 (기울이지 않은 상자) */
export function frameOf(split, box) {
  const all = split.moves.map((_, i) => boundsOf(split, [i + 1])).filter(Boolean);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const b of all) {
    const hw = (Math.abs(b.w * Math.cos(b.rot)) + Math.abs(b.h * Math.sin(b.rot))) / 2;
    const hh = (Math.abs(b.w * Math.sin(b.rot)) + Math.abs(b.h * Math.cos(b.rot))) / 2;
    x0 = Math.min(x0, b.cx - hw); x1 = Math.max(x1, b.cx + hw); y0 = Math.min(y0, b.cy - hh); y1 = Math.max(y1, b.cy + hh);
  }
  return all.length ? { x: box.x + x0 * box.w, y: box.y + y0 * box.w, w: (x1 - x0) * box.w, h: (y1 - y0) * box.w } : box;
}

/**
 * 누른 자리의 글자. x, y 는 글자 그림 자리 기준(그림 폭 단위), reach 만큼 빗나가도 됨
 * @returns {{letter:number, x:number, y:number}|null} x, y = 옮기기 전 그림에서의 자리
 */
export function hitLetter(split, x, y, reach) {
  const map = unpack(split);
  let best = null;
  for (const { m, letters } of groupsOf(split).reverse()) {
    const [u, v] = undo(m, x, y);
    const r = Math.max(1, Math.ceil((reach / m[0]) * split.w));
    const [cx, cy] = [Math.floor(u * split.w), Math.floor(v * split.w)];
    const want = new Set(letters);
    for (let py = Math.max(0, cy - r); py <= Math.min(split.h - 1, cy + r); py++) for (let px = Math.max(0, cx - r); px <= Math.min(split.w - 1, cx + r); px++) {
      const n = map[py * split.w + px];
      const d = Math.hypot(px - cx, py - cy) * m[0];
      if (n && want.has(n) && d <= r * m[0] && (!best || d < best.d - 0.01)) best = { d, letter: n, x: u, y: v };
    }
  }
  return best;
}

/** 고른 글자들을 함께 변환: 가운데(cx, cy)를 기준으로 키우고 돌리고 (dx, dy) 만큼 옮김 */
export function moveLetters(split, letters, { cx, cy, scale = 1, rot = 0, dx = 0, dy = 0 }) {
  const moves = split.moves.map((m, i) => {
    if (!letters.includes(i + 1)) return m;
    const [x, y] = apply([scale, rot, 0, 0], m[2] - cx, m[3] - cy);
    return [m[0] * scale, m[1] + rot, x + cx + dx, y + cy + dy];
  });
  return { ...split, moves };
}

/** 누른 조각(옮기기 전 그림에서의 자리)을 다른 글자의 묶음으로 */
export function givePiece(img, split, x, y, from, to) {
  const { w, h, lab, fill } = fullOf(img, split);
  // 살짝 맞닿은 획은 따로 집히게: 획을 조금 깎아서 나눈 뒤 도로 채움
  const inside = distance(fill.map((v) => 1 - v), w, h);
  const core = inside.map((d) => (d > w * 0.007 ? 1 : 0));
  const spot = components(core, w, h, lab);
  const same = fill.map((v, p) => (v && lab[p] === from ? 1 : 0));
  for (let p = 0; p < same.length; p++) if (!same[p]) spot.id[p] = 0;
  flood(spot.id, same, w);
  const rest = components(same.map((v, p) => (v && !spot.id[p] ? 1 : 0)), w, h); // 깎으면 사라지는 작은 조각
  for (let p = 0; p < same.length; p++) if (rest.id[p]) spot.id[p] = spot.list.length + rest.id[p];
  const [cx, cy] = [Math.round(x * w), Math.round(y * w)];
  let best = Infinity;
  let id = 0;
  const r = Math.ceil(w * 0.03);
  for (let py = Math.max(0, cy - r); py <= Math.min(h - 1, cy + r); py++) for (let px = Math.max(0, cx - r); px <= Math.min(w - 1, cx + r); px++) {
    const p = py * w + px;
    const d = (px - cx) ** 2 + (py - cy) ** 2;
    if (spot.id[p] && lab[p] === from && d < best) { best = d; id = spot.id[p]; }
  }
  if (!id) return split;
  // 작은 지도에서 이 조각에 든 자리를 바꾼 뒤, 테두리는 다시 가장 가까운 글자로
  const map = unpack(split).slice();
  const ink = map.map((v) => (v ? 1 : 0));
  for (let q = 0; q < map.length; q++) {
    if (!map[q]) continue;
    const sx = q % split.w;
    const sy = (q - sx) / split.w;
    const p = Math.min(h - 1, Math.floor(((sy + 0.5) * h) / split.h)) * w + Math.min(w - 1, Math.floor(((sx + 0.5) * w) / split.w));
    if (!fill[p]) map[q] = 0;
    else map[q] = spot.id[p] === id ? to : lab[p];
  }
  flood(map, ink, split.w);
  return { ...split, map: pack(map) };
}
