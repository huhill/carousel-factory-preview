// 콜라주 썸네일: 제목에서 핵심 단어는 한 글자씩 크게, 나머지는 줄마다 한 조각으로 오려 배치합니다.
// 모양(색·기울기·글꼴·가위질)은 seed 로만 정해져서, 같은 seed 면 언제 그려도 같은 그림이 나옵니다.

import { fontById, fontStack } from './fonts.js?v=20261223101506';

/** 핵심 단어에서 제목 글꼴과 번갈아 쓰는 글꼴 */
export const COLLAGE_FONTS = [fontById('notoserif'), fontById('blackhansans')];

const INK = '#1D1D1F';
const WHITE = '#FFFFFF';
const LINE = 12;     // 한 조각에 넣는 글자 수 (넘으면 두 조각으로)
const BIG_TRY = 4;   // 핵심 단어를 나눠 볼 최대 줄 수 (가장 크게 보이는 쪽을 고름)
const AUTO_MAX = 5;  // 핵심 단어를 자동으로 고를 때의 최대 글자 수

/** seed 와 번호로 정해지는 0~1 난수 생성기 */
export function seeded(seed, n = 0) {
  let a = (Math.imul(seed + 1, 0x9E3779B1) ^ Math.imul(n + 1, 0x85EBCA6B)) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 한 글자씩 나누기. 문장부호는 혼자 두지 않고 옆 글자에 붙임 */
function letters(text) {
  const chars = typeof Intl !== 'undefined' && Intl.Segmenter
    ? [...new Intl.Segmenter('ko').segment(text)].map((x) => x.segment) : [...text];
  const out = [];
  let lead = '';
  for (const ch of chars) {
    if (/^[\p{Ps}\p{Pi}]$/u.test(ch)) lead += ch;
    else if (/^\p{P}$/u.test(ch) && out.length && !lead) out[out.length - 1] += ch;
    else { out.push(lead + ch); lead = ''; }
  }
  if (lead) out.push(lead);
  return out;
}

/** 꾸밈 조각(runs) → 단어 [{ text, big, mark, italic, glue(앞 글자에 붙음), br(앞에서 줄바꿈) }] */
function toWords(runs) {
  const words = [];
  let fresh = true;
  let br = false;
  for (const run of runs) {
    for (const token of run.text.split(/(\s+)/)) {
      if (!token) continue;
      if (/^\s+$/.test(token)) {
        fresh = true;
        br ||= token.includes('\n');
        continue;
      }
      words.push({ text: token, big: run.bold, mark: run.mark, italic: run.italic, glue: !fresh, br });
      fresh = false;
      br = false;
    }
  }
  // 굵게가 없으면 자동: 짧은 형광펜 구절 → 숫자가 든 단어 → 첫 단어
  if (!words.some((w) => w.big)) {
    const count = (list) => list.reduce((n, w) => n + letters(w.text).length, 0);
    const from = words.findIndex((w) => w.mark);
    const end = words.findIndex((w, i) => i > from && !w.mark);
    const marked = from < 0 ? [] : words.slice(from, end < 0 ? words.length : end);
    const short = words.filter((w) => count([w]) <= AUTO_MAX);
    const one = short.find((w) => /\d/.test(w.text)) ?? short.find((w) => w === words[0]);
    const pick = marked.length && count(marked) <= AUTO_MAX + 1 ? marked : short.filter((w) => w === (short.find((x) => x.mark) ?? one));
    pick.forEach((w) => { w.big = true; });
  }
  // "**하품**을" 처럼 핵심 단어에 붙은 조사는 떼어놓지 않음
  words.forEach((w, i) => { if (w.glue && words[i - 1]?.big && w.text.length <= 2) w.big = true; });
  return words;
}

const bigParts = (w) => letters(w.text).map((text) => ({ text, mark: w.mark, italic: w.italic }));

/**
 * 핵심 단어 묶음 → n줄. 단어 사이에서 글자 수가 고르게 나눔 (n이 단어 수보다 많으면 글자 단위로).
 * 묶음 안에 직접 넣은 줄바꿈이 있으면 n과 상관없이 그 자리에서만 나눔
 */
function bigRows(list, n) {
  const words = [];
  for (const w of list) {
    if (w.glue && words.length) words[words.length - 1].parts.push(...bigParts(w));
    else words.push({ br: w.br, parts: bigParts(w) });
  }
  const row = (group) => {
    const parts = group.flatMap((w) => w.parts);
    group.slice(1).forEach((w) => { w.parts[0].space = true; }); // 한 줄 안의 단어 사이는 띄움
    return { big: true, parts };
  };
  if (words.slice(1).some((w) => w.br)) {
    const groups = [];
    words.forEach((w, i) => { if (i === 0 || w.br) groups.push([]); groups[groups.length - 1].push(w); });
    return groups.map(row);
  }
  if (n <= 1) return [row(words)];
  if (n > words.length) {
    // 단어 수보다 많은 줄: 글자를 고르게 나눔
    const all = words.flatMap((w) => w.parts);
    const size = Math.ceil(all.length / n);
    return Array.from({ length: Math.ceil(all.length / size) }, (_, i) => ({ big: true, parts: all.slice(i * size, (i + 1) * size) }));
  }
  // 단어 사이 나눔 자리 중 가장 긴 줄이 가장 짧아지는 조합
  const len = (a, b) => words.slice(a, b).reduce((t, w) => t + w.parts.length, 0);
  let best = null;
  const walk = (from, left, cuts) => {
    if (left === 1) {
      const all = [...cuts, words.length];
      const worst = Math.max(...all.map((c, i) => len(i ? all[i - 1] : 0, c)));
      // 같으면 나중 조합(윗줄이 긴 쪽: '답한 사람 / 0명')을 씀
      if (!best || worst <= best.worst) best = { worst, all };
      return;
    }
    for (let c = from + 1; c <= words.length - left + 1; c++) walk(c, left - 1, [...cuts, c]);
  };
  walk(0, n, []);
  return best.all.map((c, i) => row(words.slice(i ? best.all[i - 1] : 0, c)));
}

/** 나머지 글 → 줄마다 한 조각 (형광펜 부분만 다른 색 조각). 직접 넣은 줄바꿈을 지키고, 길면 비슷한 길이로 나눔 */
function stripRows(words) {
  const lines = [];
  for (const w of words) {
    if (!lines.length || w.br) lines.push([]);
    lines[lines.length - 1].push(w);
  }
  const len = (list) => list.reduce((n, w) => n + w.text.length + (w.glue ? 0 : 1), -1);
  return lines.flatMap((line) => {
    const total = len(line);
    const limit = total > LINE ? total / Math.ceil(total / LINE) + 2 : LINE;
    const rows = [[]];
    for (const w of line) {
      const row = rows[rows.length - 1];
      if (row.length && !w.glue && len([...row, w]) > limit) rows.push([w]);
      else row.push(w);
    }
    return rows.map((row) => {
      const parts = [];
      for (const w of row) {
        const last = parts[parts.length - 1];
        if (last && last.mark === w.mark && last.italic === w.italic) last.text += (w.glue ? '' : ' ') + w.text;
        else parts.push({ text: w.text, mark: w.mark, italic: w.italic });
      }
      return { big: false, parts };
    });
  });
}

function toRows(words, n) {
  const blocks = [];
  for (const w of words) {
    const last = blocks[blocks.length - 1];
    if (last && last.big === Boolean(w.big)) last.words.push(w);
    else blocks.push({ big: Boolean(w.big), words: [w] });
  }
  return blocks.flatMap((b) => (b.big ? bigRows(b.words, n) : stripRows(b.words)));
}

function setPieceFont(ctx, p, size) {
  ctx.font = `${p.italic ? 'italic ' : ''}${p.font.weights.heavy} ${size}px ${fontStack(p.font)}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(p.big ? 0 : -0.02 * size).toFixed(2)}px`;
}

/**
 * 제목 배치: 위에서 아래로 한 덩어리. 마지막 핵심 단어 뒤의 글은 큰 글자 끝에 살짝 겹쳐 이어 읽히게 함
 * → { pieces, h, lastH, overflow } (조각 좌표는 묶음 왼쪽 위 기준 가운데)
 */
export function layoutCollage(ctx, runs, opts) {
  // 핵심 단어를 1~BIG_TRY줄로 나눠 보고, 큰 글자가 가장 크게 나오는 쪽을 씀 (거의 같으면 줄이 적은 쪽)
  const words = toWords(runs);
  let best = null;
  const seen = new Set();
  for (let n = 1; n <= BIG_TRY; n++) {
    const rows = toRows(words, n);
    const key = rows.map((r) => r.parts.length).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    const out = arrangeCollage(ctx, rows, opts);
    if (!best || out.bigSize > best.bigSize * 1.08) best = out;
  }
  return best;
}

function arrangeCollage(ctx, rows, { titleFont, seed, accent, w, max, s, flip, align = 'left' }) {
  const r0 = seeded(seed);
  const fonts = [titleFont, ...COLLAGE_FONTS.filter((f) => f.id !== titleFont.id)];
  const papers = r0() < 0.5 ? [INK, WHITE, accent] : [WHITE, INK, accent];
  const fontFrom = Math.floor(r0() * fonts.length);
  const lastBig = rows.map((r) => r.big).lastIndexOf(true);
  let n = 0;
  let nBig = 0;
  rows.forEach((row, i) => {
    row.after = lastBig >= 0 && i > lastBig;
    row.em = 0;
    for (const p of row.parts) {
      const r = seeded(seed, n + 1);
      p.big = row.big;
      p.font = row.big ? fonts[(fontFrom + nBig) % fonts.length] : titleFont;
      p.paper = row.big ? papers[nBig % 3] : p.mark ? accent : row.after ? INK : WHITE;
      p.tilt = row.big ? (r() - 0.5) * 0.16 : 0;
      p.dy = row.big ? (r() - 0.5) * 0.12 : 0;
      p.corners = Array.from({ length: 8 }, () => r() - 0.5);
      setPieceFont(ctx, p, 100);
      p.em = ctx.measureText(p.text).width / 100 + (row.big ? 0.28 : 0.46);
      p.lead = p.space ? 0.14 : 0;
      row.em += p.em + p.lead;
      n += 1;
      if (row.big) nBig += 1;
    }
    row.angle = row.big ? 0 : (seeded(seed, 500 + i)() * 0.025 + 0.02) * (row.after === flip ? -1 : 1);
    row.size = Math.min((row.big ? 250 : row.after ? 126 : 88) * s, (w * (row.big ? 1 : 0.94)) / row.em);
  });

  const gap = 8 * s;
  // 앞 줄과의 간격: 핵심 단어 바로 뒤의 글은 큰 글자에 겹침
  const space = (row, prev, k) => (!prev ? 0 : row.after && prev.big ? -0.12 * prev.size * k : gap);
  const rowH = (row, k) => row.size * k * (row.big ? 1.2 : 1.4);
  const full = rows.reduce((sum, row, i) => sum + space(row, rows[i - 1], 1) + rowH(row, 1), 0);
  const k = Math.min(1, max / Math.max(1, full));
  const pieces = [];
  let y = 0;
  let bigW = 0;
  rows.forEach((row, i) => {
    const size = row.size * k;
    const h = rowH(row, k);
    const rowW = row.em * size;
    const slack = w - rowW;
    const inset = row.big ? Math.min(slack / 2, 24 * s) : 0;
    // 뒤의 글이 짧으면 큰 글자의 끝에 맞추고, 길면 살짝만 밀어 계단처럼
    const shift = row.after ? Math.min(slack, Math.max(48 * s, bigW - rowW)) : inset;
    if (row.big) bigW = inset + rowW;
    y += space(row, rows[i - 1], k);
    // 정렬 설정을 따름 (왼쪽·오른쪽은 계단 들여쓰기를 그쪽 기준으로, 가운데는 들여쓰기 없이)
    let x = align === 'center' ? slack / 2 : align === 'right' ? slack - shift : shift;
    const mid = x + rowW / 2;
    for (const p of row.parts) {
      const pw = p.em * size;
      x += p.lead * size;
      const cx = x + pw / 2;
      pieces.push({ ...p, size, w: pw, h, cx, cy: y + h / 2 + p.dy * size + Math.tan(row.angle) * (cx - mid), angle: p.tilt + row.angle });
      x += pw;
    }
    y += h;
  });
  return {
    pieces: [...pieces.filter((p) => p.big), ...pieces.filter((p) => !p.big)], // 글줄이 큰 글자 위에 얹힘
    h: y,
    lastH: rows.at(-1)?.after ? rowH(rows.at(-1), k) : 0, // 마지막 글줄 높이 (붙인 사진이 이만큼 뒤로 올라옴)
    overflow: rows.some((row) => row.size * k < (row.big ? 80 : 44) * s),
    bigSize: Math.min(...rows.filter((r) => r.big).map((r) => r.size * k), Infinity),
  };
}

/** 종이 조각 하나: 가위로 살짝 삐뚤게 자른 네모 + 글자. x, y 는 배치 기준점 */
export function drawPiece(ctx, p, x, y, s, ink) {
  ctx.save();
  ctx.translate(x + p.cx, y + p.cy);
  ctx.rotate(p.angle);
  const j = p.size * 0.1;
  const c = p.corners;
  ctx.beginPath();
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy], i) => {
    ctx.lineTo((sx * p.w) / 2 + c[i * 2] * j, (sy * p.h) / 2 + c[i * 2 + 1] * j);
  });
  ctx.closePath();
  paperShadow(ctx, s);
  ctx.fillStyle = p.paper;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  setPieceFont(ctx, p, p.size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // 글꼴마다 기준선이 달라서 한글 '가'의 실제 높이로 세로 가운데를 맞춤
  const box = ctx.measureText('가');
  ctx.fillStyle = ink;
  ctx.fillText(p.text, 0, (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
  ctx.restore();
}

export function paperShadow(ctx, s) {
  ctx.shadowColor = 'rgba(0,0,0,0.3)';
  ctx.shadowBlur = 16 * s;
  ctx.shadowOffsetX = 4 * s;
  ctx.shadowOffsetY = 8 * s;
}

/** 찢은 종이 모양의 길 (가운데 0,0 기준 w×h). depth = 들쭉날쭉한 깊이 */
export function tornPath(ctx, w, h, { seed, n, depth, step }) {
  const r = seeded(seed, n);
  const corners = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  ctx.beginPath();
  corners.forEach(([x0, y0], i) => {
    const [x1, y1] = corners[(i + 1) % 4];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const count = Math.max(2, Math.round(len / step));
    const nx = (y0 - y1) / len; // 안쪽 방향
    const ny = (x1 - x0) / len;
    let d = r() * depth;
    for (let k = 0; k < count; k++) {
      const t = (k + (k ? (r() - 0.5) * 0.7 : 0)) / count;
      d = Math.min(depth, Math.max(0, d + (r() - 0.5) * depth * 0.9));
      ctx.lineTo(x0 + (x1 - x0) * t + nx * d, y0 + (y1 - y0) * t + ny * d);
    }
  });
  ctx.closePath();
}
