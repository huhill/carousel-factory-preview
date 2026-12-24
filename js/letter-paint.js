// 타이포그래피 글자 그림의 색 바꾸기: 색이 고른 덩어리(조각)를 찾아 그 조각만 다른 색으로. 모두 브라우저 안에서 무료로 처리

const FLAT = 24;     // 이웃과 이만큼 비슷하면 평평한 곳
const NEAR = 60;     // 대표색과 이만큼 가까우면 그 색
const MAX_COLORS = 8;
const MIN_PIECE = 40; // 이보다 작은 점은 조각으로 치지 않음(px)
const EDGE = 3;      // 조각 둘레의 섞인 색을 다루는 폭(px)

const dist = (px, i, c) => Math.hypot(px[i] - c[0], px[i + 1] - c[1], px[i + 2] - c[2]);
const rgb = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));

function pixelsOf(img) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth || img.width;
  c.height = img.naturalHeight || img.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  return { c, g, data: g.getImageData(0, 0, c.width, c.height), w: c.width, h: c.height };
}

/** 넓게 쓰인 색 고르기 (가장자리의 섞인 색은 뺌) */
function mainColors(px, w, h) {
  const bins = new Map();
  let total = 0;
  for (let y = 1; y < h - 1; y += 2) {
    for (let x = 1; x < w - 1; x += 2) {
      const i = (y * w + x) * 4;
      if (px[i + 3] < 230) continue;
      const here = [px[i], px[i + 1], px[i + 2]];
      if ([i - 4, i + 4, i - w * 4, i + w * 4].some((j) => px[j + 3] < 230 || dist(px, j, here) > FLAT)) continue;
      const key = ((here[0] >> 4) << 8) | ((here[1] >> 4) << 4) | (here[2] >> 4);
      const b = bins.get(key) ?? { n: 0, sum: [0, 0, 0] };
      b.n += 1;
      for (let k = 0; k < 3; k++) b.sum[k] += here[k];
      bins.set(key, b);
      total += 1;
    }
  }
  const colors = [];
  for (const b of [...bins.values()].sort((p, q) => q.n - p.n)) {
    if (b.n < total * 0.002 || colors.length >= MAX_COLORS) break;
    const c = b.sum.map((v) => v / b.n);
    if (colors.every((o) => Math.hypot(o[0] - c[0], o[1] - c[1], o[2] - c[2]) > NEAR)) colors.push(c);
  }
  return colors;
}

const maps = new WeakMap();
/** 글자 그림 → { piece: 픽셀마다 조각 번호(0 = 없음), list: 조각들, order: 조각 순으로 늘어놓은 픽셀, ink: 투명하지 않은 픽셀 }. 그림마다 한 번만 계산 */
export function piecesOf(img) {
  if (maps.has(img)) return maps.get(img);
  const { data: { data: px }, w, h } = pixelsOf(img);
  const colors = mainColors(px, w, h);
  const n = w * h;
  const tone = new Uint8Array(n);
  const ink = new Uint8Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    if (px[i + 3]) ink[p] = 1;
    if (px[i + 3] < 200) continue;
    let best = NEAR;
    colors.forEach((c, k) => { const d = dist(px, i, c); if (d < best) { best = d; tone[p] = k + 1; } });
  }
  const piece = new Int32Array(n);
  const order = new Int32Array(n);
  const list = [];
  let end = 0;
  for (let start = 0; start < n; start++) {
    if (!tone[start] || piece[start]) continue;
    const from = end;
    const id = list.length + 1;
    piece[start] = id;
    order[end++] = start;
    for (let at = from; at < end; at++) {
      const p = order[at];
      const x = p % w;
      const visit = (q) => { if (!piece[q] && tone[q] === tone[start]) { piece[q] = id; order[end++] = q; } };
      if (x) visit(p - 1);
      if (x < w - 1) visit(p + 1);
      if (p >= w) visit(p - w);
      if (p < n - w) visit(p + w);
    }
    if (end - from < MIN_PIECE) {
      // 점은 되돌려 섞인 색으로 다룸 (tone 을 지워 다시 찾지 않게)
      for (let at = from; at < end; at++) { piece[order[at]] = 0; tone[order[at]] = 0; }
      end = from;
    } else list.push({ from, end, tone: tone[start] - 1 });
  }
  const map = { w, h, colors, piece, order, list, ink };
  maps.set(img, map);
  return map;
}

/**
 * 누른 자리의 조각 찾기 (조금 빗나가도 가장 가까운 조각)
 * @param {number} u 글자 그림 안 가로 위치 0~1
 * @param {number} reach 빗나가도 되는 거리(글자 그림 px)
 * @returns {{spot:number, tone:number}|null} spot = 조각을 가리키는 픽셀 번호(작품에 저장하는 값), tone = 원래 색 번호
 */
export function pickPiece(img, u, v, reach) {
  const { w, h, piece, order, list } = piecesOf(img);
  const cx = Math.floor(u * w);
  const cy = Math.floor(v * h);
  const r = Math.ceil(reach);
  let found = 0;
  let best = r * r + 1;
  for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++) {
    for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++) {
      const d = (x - cx) ** 2 + (y - cy) ** 2;
      if (d < best && piece[y * w + x]) { best = d; found = piece[y * w + x]; }
    }
  }
  return found ? { spot: order[list[found - 1].from], tone: list[found - 1].tone } : null;
}

/** 검은 획을 희게 (색이 있는 곳은 그대로): 0~255 색 세 개를 바로 고침 */
function whiten(px, i) {
  const gray = 1 - Math.min(1, (Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2])) / 90);
  for (let k = 0; k < 3; k++) px[i + k] += (255 - 2 * px[i + k]) * gray;
}

/** 이 픽셀에 색 a 가 얼마나 섞였는지 0~1 (다른 대표색과 섞인 것으로 보고 계산) */
function shareOf(px, i, colors, tone) {
  if (px[i + 3] < 200) return 1;
  const a = colors[tone];
  let best = dist(px, i, a);
  let share = best < 45 ? 1 : 0;
  colors.forEach((b, k) => {
    if (k === tone) return;
    const ab = [0, 1, 2].map((j) => a[j] - b[j]);
    const t = Math.min(1, Math.max(0, [0, 1, 2].reduce((s, j) => s + (px[i + j] - b[j]) * ab[j], 0) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2)));
    const miss = Math.hypot(...[0, 1, 2].map((j) => px[i + j] - b[j] - ab[j] * t));
    if (miss < best && miss < 60) { best = miss; share = t; }
  });
  return share;
}

const results = new WeakMap();
/**
 * 색을 바꾼 글자 그림. 바꿀 게 없으면 받은 그림 그대로
 * @param {[number, string][]} paint [조각 픽셀 번호, 색] 목록
 * @param {boolean} white 칠하지 않은 검은 획을 희게 (어두운 배경의 손글씨)
 */
export function paintedLettering(img, paint, white = false) {
  if (!paint.length && !white) return img;
  const key = `${white}|${paint.join('|')}`;
  if (results.get(img)?.key === key) return results.get(img).canvas;
  const { c, g, data, w, h } = pixelsOf(img);
  const px = data.data;
  const old = paint.length ? px.slice() : px;
  if (white) for (let i = 0; i < px.length; i += 4) if (px[i + 3]) whiten(px, i);
  if (paint.length) {
    const { colors, piece, order, list } = piecesOf(img);
    const used = new Uint8Array(w * h); // 같은 색 조각 둘 사이에 낀 픽셀을 두 번 칠하지 않게 (색마다 한 자리)
    for (const [spot, hex] of paint) {
      const one = list[piece[spot] - 1];
      if (!one) continue;
      const base = [...colors[one.tone]];
      if (white) whiten(base, 0);
      const to = rgb(hex);
      const bit = 1 << one.tone;
      const apply = (p, share) => {
        used[p] |= bit;
        for (let k = 0; k < 3; k++) px[p * 4 + k] = old[p * 4 + 3] < 200 ? to[k] : px[p * 4 + k] + (to[k] - base[k]) * share;
      };
      let ring = [];
      const spread = (p) => {
        const x = p % w;
        for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
          if (q >= 0 && q < piece.length && !piece[q] && old[q * 4 + 3] && !(used[q] & bit)) { apply(q, shareOf(old, q * 4, colors, one.tone)); ring.push(q); }
        }
      };
      for (let at = one.from; at < one.end; at++) { apply(order[at], 1); spread(order[at]); }
      for (let step = 1; step < EDGE; step++) { const last = ring; ring = []; last.forEach(spread); }
    }
  }
  g.putImageData(data, 0, 0);
  results.set(img, { key, canvas: c });
  return c;
}
