// 큐레이션 카드 그리기: 항목 장 A·B·C + 정리 장 (정리 장은 항목 장의 모양을 따름)
//  A 사진 중심 · B 포인트 색 바탕과 큰 번호 · C 큰 이름과 목차
// 글자 맞춤·사진·출처처럼 다른 카드와 같이 쓰는 도구는 render.js 가 kit 으로 넘겨줌

import { hasAlpha } from './cutout.js?v=20261224163610';
import { fontStack } from './fonts.js?v=20261224163610';

export const CUR_PLACEHOLDERS = { name: '이름을 입력하세요', text: '추천하는 이유', meta: '짧은 정보 (저자·위치·가격 등)', list: '정리 장 제목', empty: '큐레이션 장을 만들면 여기에 목록이 모여요' };

const pad2 = (n) => String(n).padStart(2, '0');
const oneLine = (t) => (t ?? '').replace(/\*\*|==|__/g, '').replace(/\s*\n\s*/g, ' ').trim();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const MARGIN = 72;

/** a 색에 b 색을 k(0~1)만큼 섞음 */
function mix(a, b, k) {
  const at = (hex, i) => parseInt(hex.slice(1 + i, 3 + i), 16);
  return `#${[0, 2, 4].map((i) => Math.round(at(a, i) * (1 - k) + at(b, i) * k).toString(16).padStart(2, '0')).join('')}`;
}

export function drawCuration(ctx, W, H, s, fonts, slide, kit) {
  const draw = { curA: drawA, curB: drawB, curC: drawC, curList: drawList }[slide.layout];
  return draw({ ctx, W, H, s, fonts, slide, kit, C: kit.C, foot: kit.tallBottom });
}

/** 글 한 덩어리 맞추기. 비어 있으면 편집 화면에서만 흐린 안내를 보여주고, 내보낼 때는 자리도 차지하지 않음 */
function para(e, { field, text, hint, font, weight, x, w, size, min, lh, maxLines = Infinity, maxHeight = Infinity, tracking = -0.02, color, align = e.kit.align.body }) {
  const { ctx, kit, s } = e;
  const empty = !(text ?? '').trim();
  if (empty && kit.exporting) return { h: 0, lines: 0, overflow: false, draw() {} };
  const fit = kit.fitText(ctx, empty ? hint : text, {
    font, weight, maxWidth: w, maxHeight, maxLines, size: size * s, minSize: min * s, tracking, lineHeight: lh,
  });
  const lineH = fit.size * lh;
  const h = fit.lines.length * lineH;
  return {
    h, lineH, size: fit.size, overflow: fit.overflow,
    draw(y) {
      const show = kit.addTextBox({
        field, x, y, w, h, size: fit.size, lineH, weight, family: fontStack(font), color, align, tracking, anchor: 'top', placeholder: hint,
      });
      if (!show) return;
      ctx.globalAlpha = empty ? 0.35 : 1;
      ctx.fillStyle = color;
      kit.drawLines(ctx, fit, kit.alignX(align, x, w), y, lineH, align);
      ctx.globalAlpha = 1;
    },
  };
}

/** 이름 + 이유 + 정보를 위에서 아래로 */
function block(e, { x, w, nameSize, nameMin, color, sub, nameLines = 2, lines, maxH }) {
  const { fonts, slide } = e;
  const { s } = e;
  const name = para(e, { field: 'name', text: slide.item.name, hint: CUR_PLACEHOLDERS.name, font: fonts.title, weight: fonts.title.weights.heavy, x, w, size: nameSize, min: nameMin, lh: 1.14, maxLines: nameLines, tracking: -0.035, color, align: e.kit.align.title });
  const { reason, meta } = notes(e, { x, w, color, sub, lines, maxH: maxH && maxH - name.h - 22 * s });
  const g1 = reason.h ? 22 * s : 0;
  const g2 = meta.h ? 22 * s : 0;
  return {
    name,
    h: name.h + g1 + reason.h + g2 + meta.h,
    overflow: name.overflow || reason.overflow || meta.overflow,
    draw(y) {
      name.draw(y);
      reason.draw(y + name.h + g1);
      meta.draw(y + name.h + g1 + reason.h + g2);
    },
  };
}

/** 첫 줄이 통째로 따옴표 한마디이고 아래에 소개가 이어지면, 한마디만 굵게 */
const boldQuote = (text) => (text ?? '').replace(/^\s*([“"][^\n*]+[”"])[ \t]*(?=\n+\s*\S)/, '**$1**');

function notes(e, { x, w, color, sub, size = 42, metaSize = 33, lines = 5, maxH = Infinity }) {
  const { fonts, slide, s } = e;
  const font = fonts.body;
  const meta = para(e, { field: 'meta', text: slide.item.meta, hint: CUR_PLACEHOLDERS.meta, font, weight: font.weights.body, x, w, size: metaSize, min: 26, lh: 1.4, maxLines: 2, color: sub });
  const room = maxH - (meta.h ? meta.h + 22 * s : 0);
  return {
    meta,
    reason: para(e, { field: 'text', text: boldQuote(slide.text), hint: CUR_PLACEHOLDERS.text, font, weight: font.weights.body, x, w, size, min: 32, lh: 1.5, maxLines: lines, maxHeight: room, color }),
  };
}

// ── 사진 ──────────────────────────────────────

/** 잘라서 채우지 않고 통째로 보여줄 그림인지: 배경 없는 PNG, 세로로 긴 그림(책 표지 등). 카드에서 직접 정할 수도 있음 */
function isWhole(image, fit) {
  if (fit === 'cover' || fit === 'contain') return fit === 'contain';
  const [w, h] = sizeOf(image);
  return hasAlpha(image) || h / w >= 1.15;
}
const sizeOf = (img) => [img.naturalWidth || img.width, img.naturalHeight || img.height];

/** 그림을 통째로 올려놓기 (불투명한 그림에는 옅은 그림자). frame 을 주면 끌어서 옮기는 자리로 기록 */
function placeWhole({ ctx, s, kit }, image, { cx, cy, maxW, maxH, focus, range = [0, 0], track = false, clip = null }) {
  const [iw, ih] = sizeOf(image);
  const zoom = clamp(focus?.zoom ?? 1, kit.zoomMin, kit.zoomMax);
  const scale = Math.min(maxW / iw, maxH / ih) * zoom;
  const [w, h] = [iw * scale, ih * scale];
  const x = cx - w / 2 + ((focus?.x ?? 0.5) - 0.5) * range[0];
  const y = cy - h / 2 + ((focus?.y ?? 0.5) - 0.5) * range[1];
  ctx.save();
  if (clip) { ctx.beginPath(); ctx.rect(...clip); ctx.clip(); }
  if (!hasAlpha(image)) {
    ctx.shadowColor = 'rgba(0,0,0,0.26)';
    ctx.shadowBlur = Math.min(40 * s, w * 0.09);
    ctx.shadowOffsetY = Math.min(20 * s, w * 0.045);
  }
  ctx.drawImage(image, x, y, w, h);
  ctx.restore();
  // 끈 만큼 그대로 따라오도록 움직임 범위를 음수로 (렌더러의 다른 사진과 같은 규칙)
  if (track) kit.setFrame({ ...(clip ? { x: clip[0], y: clip[1], w: clip[2], h: clip[3] } : { x, y, w, h }), overflowX: -range[0], overflowY: -range[1], scale, zoom });
}

/** 사진 칸: 꽉 채우거나, 통째로 보여줄 그림이면 옅은 색 판 위에 (keep: 통째로 올릴 때 아래에 비워 둘 높이) */
function photoPanel(e, x, y, w, h, keep = 0) {
  const { ctx, slide, kit, C } = e;
  if (!isWhole(slide.image, slide.item.fit)) { kit.drawImageCover(ctx, slide.image, x, y, w, h, slide.focus, true, kit.photoFx); return; }
  ctx.fillStyle = mix(C.bg, C.text, 0.1);
  ctx.fillRect(x, y, w, h);
  placeWhole(e, slide.image, { cx: x + w / 2, cy: y + (h - keep) / 2, maxW: w * 0.84, maxH: (h - keep) * (keep ? 0.88 : 0.82), focus: slide.focus, range: [w, h], track: true, clip: [x, y, w, h] });
}

/** 보이는 획의 상자를 기준으로 큰 번호 놓기. 상자를 넘으면 줄임. @returns 획의 높이 */
function bigNumber({ ctx, fonts, kit }, text, { size, color, maxW, maxH = Infinity, x = null, cx = null, top = null, cy = null }) {
  const font = fonts.title;
  const measure = (px) => { kit.setFont(ctx, font, font.weights.heavy, px, -0.05); return ctx.measureText(text); };
  ctx.save();
  ctx.textAlign = 'left';
  let m = measure(size);
  const inkW = (t) => t.actualBoundingBoxLeft + t.actualBoundingBoxRight;
  const inkH = (t) => t.actualBoundingBoxAscent + t.actualBoundingBoxDescent;
  const k = Math.min(1, maxW / inkW(m), maxH / inkH(m));
  if (k < 1) m = measure(size * k);
  const px = x != null ? x + m.actualBoundingBoxLeft : cx - inkW(m) / 2 + m.actualBoundingBoxLeft;
  const py = (top != null ? top : cy - inkH(m) / 2) + m.actualBoundingBoxAscent;
  ctx.fillStyle = color;
  ctx.fillText(text, px, py);
  ctx.restore();
  return inkH(m);
}

const shownImage = ({ slide }) => (slide.useImage ? slide.image : null);
const inkOnAccent = ({ C, kit }) => (kit.contrastRatio(C.bg, C.accent) >= 2.2 ? C.bg : kit.contrastText(C.accent));
const accentInk = ({ C, kit }) => (kit.contrastRatio(C.accent, C.bg) >= 1.6 ? C.accent : C.text);

// ── A. 사진 중심 ───────────────────────────────

/** 사진 위 번호가 잘 읽히게 사진 아래쪽만 살짝 어둡게 (통째로 올린 그림은 옅은 판 위라 그대로) */
function numberShade({ ctx, W, s, slide }, photoH) {
  if (isWhole(slide.image, slide.item.fit)) return;
  const h = Math.min(320 * s, photoH * 0.6);
  const g = ctx.createLinearGradient(0, photoH - h, 0, photoH);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.62)');
  ctx.fillStyle = g;
  ctx.fillRect(0, photoH - h, W, h);
}

/** 사진 아래쪽에 얹는 번호. 자리는 제목 정렬을 따름. bottom = 숫자 아래 끝 */
function photoNumber(e, no, bottom) {
  const { ctx, W, s, fonts, slide, kit, C } = e;
  const whole = isWhole(slide.image, slide.item.fit);
  const m = MARGIN * s;
  const font = fonts.title;
  ctx.save();
  kit.setFont(ctx, font, font.weights.heavy, 132 * s, -0.05);
  ctx.textAlign = 'left';
  const t = ctx.measureText(no);
  const w = t.actualBoundingBoxLeft + t.actualBoundingBoxRight;
  ctx.shadowColor = whole ? mix(C.bg, C.text, 0.1) : 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 18 * s;
  // 어두운 포인트 색은 어두워진 사진 위에서 안 보이므로 흰색
  ctx.fillStyle = whole ? accentInk(e) : kit.contrastRatio(C.accent, '#000000') >= 8 ? C.accent : '#ffffff';
  ctx.fillText(no, kit.alignLeft(kit.align.title, m, W - m * 2, w) + t.actualBoundingBoxLeft, bottom - t.actualBoundingBoxDescent);
  ctx.restore();
}

function drawA(e) {
  const { ctx, W, H, s, slide, kit, C, foot } = e;
  const image = shownImage(e);
  const m = MARGIN * s;
  const no = pad2(slide.no);
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  const bottom = m + foot;
  // 설명이 길면 사진 칸을 줄여 자리를 내줌 (사진은 적어도 카드의 30%)
  const text = block(e, { x: m, w: W - m * 2, nameSize: 80, nameMin: 46, color: C.text, sub: mix(C.text, C.bg, 0.36), lines: 8, maxH: H * 0.7 - 60 * s - bottom });
  const need = 60 * s + text.h + bottom;
  const photoH = Math.round(clamp(H - need, H * 0.3, H * 0.652));
  if (image) {
    photoPanel(e, 0, 0, W, photoH, kit.align.title === 'center' ? 150 * s : 0); // 가운데 번호가 표지를 가리지 않게
    numberShade(e, photoH);
  } else {
    ctx.fillStyle = C.accent;
    ctx.fillRect(0, 0, W, photoH);
    bigNumber(e, no, { size: 830 * s, color: inkOnAccent(e), maxW: W - m * 1.6, maxH: photoH * 0.74, cx: W / 2, cy: photoH / 2 });
  }
  const y = photoH + 60 * s + Math.max(0, H - photoH - need) * 0.3;
  kit.textLayer(ctx);
  if (image) photoNumber(e, no, photoH - (kit.creditLabel(slide.credit) ? 60 : 36) * s);
  text.draw(y);
  kit.drawCredit(ctx, W, s, slide.credit, { bottom: photoH - 9 * s, m });
  return { overflow: text.overflow || need > H * 0.7 + 1 };
}

// ── B. 포인트 색 바탕 + 큰 번호 ─────────────────

function drawB(e) {
  const { ctx, W, H, s, slide, kit, C, foot } = e;
  const image = shownImage(e);
  const m = MARGIN * s;
  const no = pad2(slide.no);
  ctx.fillStyle = C.accent;
  ctx.fillRect(0, 0, W, H);

  const color = kit.contrastText(C.accent);
  const text = block(e, { x: m, w: W - m * 2, nameSize: 92, nameMin: 50, color, sub: color });
  const y = Math.min(H * 0.72, H - m - foot - text.h);
  const numTop = 72 * s;
  if (image) {
    const photoTop = Math.min(330 * s, y * 0.34);
    const photoBottom = y - 48 * s;
    bigNumber(e, no, { size: 480 * s, color: inkOnAccent(e), maxW: W - m * 2, maxH: (photoTop - numTop) * 1.36, x: m, top: numTop });
    if (isWhole(slide.image, slide.item.fit)) {
      const top = photoTop * 0.62;
      const maxW = W * 0.72;
      const maxH = photoBottom - top;
      const [iw, ih] = sizeOf(slide.image);
      const w = iw * Math.min(maxW / iw, maxH / ih);
      placeWhole(e, slide.image, { cx: W - 66 * s - w / 2, cy: top + maxH / 2, maxW, maxH, focus: slide.focus, range: [W, H], track: true });
    } else kit.drawImageCover(ctx, slide.image, m, photoTop, W - m, photoBottom - photoTop, slide.focus, true, kit.photoFx);
    kit.textLayer(ctx);
    text.draw(y);
    kit.drawCredit(ctx, W, s, slide.credit, { bottom: photoBottom - 9 * s, m: m + 16 * s });
  } else {
    bigNumber(e, no, { size: 860 * s, color: inkOnAccent(e), maxW: W - m * 1.6, maxH: y - 60 * s - numTop, cx: W / 2, cy: (numTop + y - 40 * s) / 2 });
    kit.textLayer(ctx);
    text.draw(y);
  }
  return { overflow: text.overflow || text.h > H * 0.5 };
}

// ── C. 큰 이름 + 목차 ──────────────────────────

function drawC(e) {
  const { ctx, W, H, s, fonts, slide, kit, C, foot } = e;
  const image = shownImage(e);
  const m = MARGIN * s;
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  // 목차: 항목이 많으면 줄 간격과 글자를 줄이고, 그만큼 사진을 조금 줄임
  const n = slide.items.length;
  const row = Math.min(56 * s, Math.max(40 * s, (300 * s) / n));
  const size = Math.min(30 * s, row * 0.62);
  const font = fonts.body;
  const names = slide.items.map((it) => oneLine(it.name) || '…');
  kit.setFont(ctx, font, font.weights.heavy, size, -0.02);
  const numW = 34 * s;
  const maxCol = (W - m * 2) * 0.38;
  const col = Math.min(maxCol, numW + Math.max(...names.map((t) => ctx.measureText(t).width)) + 12 * s);
  const colX = W - m - col;

  const { reason, meta } = notes(e, { x: m, w: colX - m - 48 * s, color: C.text, sub: mix(C.text, C.bg, 0.36), size: 38, metaSize: 30 });
  const gap = meta.h && reason.h ? 22 * s : 0;
  const bodyH = Math.max(row * n, reason.h + gap + meta.h, 276 * s);
  const y = H - 60 * s - foot - bodyH;

  // 이름: 되도록 한 줄로 크게, 안 되면 두 줄
  const nameOpts = { field: 'name', text: slide.item.name, hint: CUR_PLACEHOLDERS.name, font: fonts.title, weight: fonts.title.weights.heavy, x: m, w: W - m * 2, tracking: -0.04, color: C.text, align: kit.align.title };
  let name;
  if (image) {
    const head = Math.min(300 * s, y * 0.32);
    const room = head - 56 * s;
    name = para(e, { ...nameOpts, size: 166, min: 104, lh: 1.14, maxLines: 1, maxHeight: room });
    if (name.overflow) name = para(e, { ...nameOpts, size: 104, min: 46, lh: 1.14, maxLines: 2, maxHeight: room });
    photoPanel(e, 0, head, W, y - 52 * s - head);
    kit.textLayer(ctx);
    name.draw((head - name.h) / 2 + 6 * s);
  } else {
    const top = Math.min(130 * s, H * 0.08);
    const room = y - 60 * s - top;
    // 아주 크게. 단, 낱말이 중간에서 끊기지 않는 크기까지만
    const words = oneLine(slide.item.name || CUR_PLACEHOLDERS.name).split(' ');
    const widest = sharedSize(e, words, fonts.title, fonts.title.weights.heavy, { size: 250 * s, min: 60 * s, maxW: (W - m * 2) * 0.98, tracking: -0.04 });
    name = para(e, { ...nameOpts, size: widest / s, min: 60, lh: 1.12, maxLines: 4, maxHeight: room });
    kit.textLayer(ctx);
    name.draw(top);
  }
  reason.draw(y);
  meta.draw(y + reason.h + gap);

  const mark = kit.contrastText(C.mark);
  const faded = mix(C.text, C.bg, 0.42);
  ctx.textAlign = 'left';
  names.forEach((raw, i) => {
    const on = i === slide.no - 1;
    const cy = y + row * i + row / 2;
    const w = on ? font.weights.heavy : font.weights.body;
    kit.setFont(ctx, font, w, size, -0.02);
    const text = ellipsis(ctx, raw, col - numW - 10 * s);
    ctx.fillStyle = on ? C.text : faded;
    ctx.fillText(String(i + 1), colX, cy);
    if (on) {
      ctx.fillStyle = C.mark;
      ctx.fillRect(colX + numW - 10 * s, cy - size * 0.72, ctx.measureText(text).width + 20 * s, size * 1.44);
      ctx.fillStyle = mark;
    }
    ctx.fillText(text, colX + numW, cy);
  });
  if (image) kit.drawCredit(ctx, W, s, slide.credit, { bottom: y - 61 * s, m });
  return { overflow: name.overflow || reason.overflow || meta.overflow };
}

// ── 정리 장 ───────────────────────────────────

function ellipsis(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** 모든 이름이 한 줄에 들어가는 같은 크기 (min 아래로는 줄이지 않고 말줄임) */
function sharedSize({ ctx, kit }, texts, font, weight, { size, min, maxW, tracking = -0.035 }) {
  kit.setFont(ctx, font, weight, size, tracking);
  const widest = Math.max(1, ...texts.map((t) => ctx.measureText(t).width));
  return Math.max(Math.min(min, size), Math.min(size, (size * maxW) / widest));
}

function drawList(e) {
  const { ctx, W, H, s, fonts, slide, kit, C, foot } = e;
  const style = slide.style ?? 'curA';
  const m = MARGIN * s;
  const items = slide.items.map((it) => ({ ...it, name: oneLine(it.name) || '…', meta: oneLine(it.meta) }));
  const bg = style === 'curB' ? C.accent : style === 'curC' ? C.mark : C.bg;
  const ink = style === 'curA' ? C.text : kit.contrastText(bg);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const head = (opts) => para(e, { field: 'text', text: slide.text, hint: CUR_PLACEHOLDERS.list, font: fonts.title, weight: fonts.title.weights.heavy, x: m, w: W - m * 2, lh: 1.16, tracking: -0.035, color: ink, align: kit.align.title, ...opts });
  if (!items.length) {
    kit.textLayer(ctx);
    const title = head({ size: 80, min: 46, maxLines: 2 });
    title.draw(m);
    if (!kit.exporting) {
      kit.setFont(ctx, fonts.body, fonts.body.weights.body, 32 * s, 0);
      ctx.textAlign = 'center';
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = ink;
      ctx.fillText(CUR_PLACEHOLDERS.empty, W / 2, H / 2);
      ctx.globalAlpha = 1;
    }
    return { overflow: title.overflow };
  }
  return (style === 'curB' ? listGrid : listRows)(e, { items, head, ink, bg, m, foot, big: style === 'curC' });
}

/** A: 번호·이름·정보 줄 / C: 항목 장의 목차가 화면 가득 커진 모양 */
function listRows(e, { items, head, ink, bg, m, foot, big }) {
  const { ctx, W, H, s, fonts, kit } = e;
  const font = fonts.title;
  // 조금만 줄이면 한 줄에 들어가는 제목은 한 줄로 ('6편'만 다음 줄로 떨어지지 않게)
  const single = big ? null : head({ size: 92, min: 74, maxLines: 1 });
  const title = single && !single.overflow ? single : head(big ? { size: 46, min: 36, maxLines: 2 } : { size: 92, min: 52, maxLines: 2 });
  kit.textLayer(ctx);
  title.draw(m);
  const top = m + title.h + (big ? 40 : 64) * s;
  const avail = H - m - foot - top;
  const row = Math.min((big ? 214 : 176) * s, avail / items.length);
  const k = row / ((big ? 214 : 176) * s);
  const x = m + (big ? 72 : 200) * s;
  const maxW = W - m - x;
  const a = kit.align.body;
  const size = sharedSize(e, items.map((it) => it.name), font, font.weights.heavy, { size: Math.min((big ? 112 : 56) * s, row * (big ? 0.53 : 0.46)), min: Math.min(40 * s, row * 0.46), maxW });
  const metaSize = Math.max(22 * s, 33 * s * Math.min(1, k * 1.1));
  ctx.textAlign = 'left';
  items.forEach((it, i) => {
    const y = top + row * i;
    const showMeta = it.meta && size * 1.1 + metaSize * 1.5 < row * 0.96;
    const cy = y + size * 0.6;
    const no = big ? String(i + 1) : pad2(i + 1);
    const setNo = () => kit.setFont(ctx, font, font.weights.heavy, big ? Math.min(46 * s, size * 0.6) : size * 1.5, -0.04);
    kit.setFont(ctx, font, font.weights.heavy, size, -0.04);
    const name = ellipsis(ctx, it.name, maxW);
    const nameW = ctx.measureText(name).width;
    setNo();
    // 왼쪽 정렬은 이름 줄을 맞춘 표, 가운데·오른쪽은 '번호 이름'을 한 덩어리로
    const step = a === 'left' ? x - m : ctx.measureText(no).width + 28 * s;
    const noX = kit.alignLeft(a, m, W - m * 2, step + nameW);
    ctx.fillStyle = big ? ink : accentInk(e);
    ctx.fillText(no, noX, big ? y + size * 0.36 : cy);
    kit.setFont(ctx, font, font.weights.heavy, size, -0.04);
    ctx.fillStyle = ink;
    ctx.fillText(name, noX + step, cy);
    if (!showMeta) return;
    kit.setFont(ctx, fonts.body, fonts.body.weights.body, metaSize, -0.02);
    ctx.fillStyle = mix(ink, bg, 0.2);
    const meta = ellipsis(ctx, it.meta, maxW);
    ctx.fillText(meta, a === 'left' ? x : kit.alignLeft(a, m, W - m * 2, ctx.measureText(meta).width), y + size * 1.16 + metaSize * 0.85);
  });
  return { overflow: title.overflow };
}

/** B: 제목 칸 + 항목마다 사진 칸 */
function listGrid(e, { items, head, ink, m, foot }) {
  const { ctx, W, H, s, fonts, kit, C } = e;
  const cells = items.length + 1;
  const cols = (W / H >= 0.95 && cells > 4) || cells > 8 ? 3 : 2;
  const rows = Math.ceil(cells / cols);
  const gap = 34 * s;
  const cw = (W - m * 2 - gap * (cols - 1)) / cols;
  const ch = (H - m * 2 - foot - gap * (rows - 1)) / rows;
  const font = fonts.title;
  const cap = sharedSize(e, items.map((it) => it.name), font, font.weights.heavy, { size: Math.min(42 * s, ch * 0.14), min: 28 * s, maxW: cw });
  const ph = ch - cap * 1.7;
  const panel = kit.contrastRatio(C.bg, C.accent) >= 1.3 ? C.bg : kit.contrastText(C.accent);
  items.forEach((it, i) => {
    const at = i + 1;
    const x = m + (cw + gap) * (at % cols);
    const y = m + (ch + gap) * Math.floor(at / cols);
    if (it.image && !isWhole(it.image, it.fit)) kit.drawImageCover(ctx, it.image, x, y, cw, ph, it.focus);
    else {
      ctx.fillStyle = it.image ? mix(C.bg, C.text, 0.1) : panel;
      ctx.fillRect(x, y, cw, ph);
      if (it.image) placeWhole(e, it.image, { cx: x + cw / 2, cy: y + ph / 2, maxW: cw * 0.84, maxH: ph * 0.86, focus: null, clip: [x, y, cw, ph] });
      else bigNumber(e, pad2(i + 1), { size: 300 * s, color: kit.contrastRatio(C.accent, panel) >= 1.6 ? C.accent : C.text, maxW: cw * 0.86, maxH: ph * 0.72, cx: x + cw / 2, cy: y + ph / 2 });
    }
  });
  kit.textLayer(ctx);
  ctx.textAlign = 'left';
  items.forEach((it, i) => {
    const at = i + 1;
    kit.setFont(ctx, font, font.weights.heavy, cap, -0.035);
    ctx.fillStyle = ink;
    const name = ellipsis(ctx, it.name, cw);
    ctx.fillText(name, kit.alignLeft(kit.align.body, m + (cw + gap) * (at % cols), cw, ctx.measureText(name).width), m + (ch + gap) * Math.floor(at / cols) + ph + cap);
  });
  const title = head({ size: 90, min: 40, maxLines: 5, w: cw, maxHeight: ch, color: inkOnAccent(e) });
  title.draw(m - 8 * s);
  return { overflow: title.overflow };
}
