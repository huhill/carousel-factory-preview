// 캔버스 렌더러: 슬라이드 하나를 지정 해상도로 그립니다.
// 모든 수치는 1080px 기준으로 잡고 짧은 변 길이에 비례해 축소/확대합니다.

import { BRAND, CREDIT_FONT, CREDIT_STYLE, EMPHASIS_STYLE } from './config.js?v=20261211110636';
import { fontStack } from './fonts.js?v=20261211110636';
import { isPixel } from './pixel.js?v=20261211110636';
import { cutoutOf, cutoutSticker, hasAlpha } from './cutout.js?v=20261211110636';
import { drawPiece, layoutCollage, paperShadow, tornPath } from './collage.js?v=20261211110636';

/** 이번 렌더의 색: config 의 브랜드 색 + 설정에서 바꾼 색 */
let C = { ...BRAND.colors };

// 렌더러가 그리는 안내 문구 (폰트 미리 불러오기에 사용)
export const PLACEHOLDERS = {
  title: '썸네일 타이틀을 입력하세요',
  body: '본문을 입력하세요',
  cta: 'CTA 문구를 입력하세요',
  image: '이미지 생성 전',
};

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('이미지를 불러오지 못했습니다.'));
    img.src = src;
  });
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} slide  { kind:'cover'|'body'|'cta', ... }
 * @param {{width:number, height:number, logo:HTMLImageElement|null, bodyImages:boolean,
 *          fonts:{title:object, body:object}}} opts
 * @returns {{overflow:boolean}}
 */
export function renderSlide(canvas, slide, opts) {
  imageFrame = null;
  textBoxes = [];
  hiddenField = opts.hideField ?? null;
  markReveal = Number.isFinite(opts.markReveal) || typeof opts.markReveal === 'function' ? opts.markReveal : null;
  markCount = 0;
  markTexts = [];
  creditMark = slide.creditMark !== false;
  beforeText = typeof opts.beforeText === 'function' ? opts.beforeText : null;
  C = { ...BRAND.colors, ...(opts.colors ?? {}) };
  align = { title: 'left', body: 'left', cta: 'center', credit: 'left', ...(opts.align ?? {}) };
  const result = drawSlide(canvas, slide, opts);
  textLayer(canvas.getContext('2d')); // 글자가 하나도 없던 장이면 여기서
  // imageFrame: 이미지가 그려진 영역 (끌어서 위치 맞추기용)
  // textBoxes : 글자가 그려진 영역과 글꼴 정보 (카드 위에서 바로 수정하기용)
  // markCount: 형광펜 덩어리 수 (릴스에서 칠하는 애니메이션 시간 계산용)
  return { ...result, imageFrame, textBoxes, markCount, markTexts };
}

/**
 * 형광펜 칠하기 진행도 (릴스용). null 이면 다 칠한 상태(카드 그대로).
 * 숫자 t 면 그려지는 순서대로 k번째 형광펜이 (t - k) 만큼(0~1) 왼쪽부터 칠해짐.
 * 함수 f 면 k번째 형광펜이 f(k) 만큼(0~1) 칠해짐 (여러 개를 겹쳐 칠할 때)
 */
let markReveal = null;
let markCount = 0;
/** 글자를 그리기 직전에 한 번 부르는 함수 (배경·사진 위, 글자 아래에 스티커를 그림) */
let beforeText = null;
function textLayer(ctx) {
  if (!beforeText) return;
  const fn = beforeText;
  beforeText = null;
  ctx.save();
  fn(ctx);
  ctx.restore();
}
/** 그려진 순서대로 형광펜 덩어리의 글자 (릴스에서 음성과 맞출 때 씀) */
let markTexts = [];

/**
 * 이번 렌더의 글자 영역 목록.
 * { field, x, y, w, h, size, lineH, weight, family, color, align, tracking, anchor, placeholder }
 * anchor: 'top'(위에서 아래로 늘어남) | 'bottom'(아래 기준으로 위로 늘어남) | 'center'
 */
let textBoxes = [];
/** 수정 중인 칸은 캔버스에 그리지 않음 (그 위에 입력칸이 겹쳐 뜨므로) */
let hiddenField = null;

/** 이번 렌더의 정렬 설정 { title, body, cta }: 'left' | 'center' | 'right' */
let align = { title: 'left', body: 'left', cta: 'center', credit: 'left' };

/** 정렬에 맞는 글자 기준 x (왼쪽 여백 m, 폭 w 영역 안) */
const alignX = (a, m, w) => (a === 'center' ? m + w / 2 : a === 'right' ? m + w : m);

/** 정렬에 맞춰 폭 itemW 짜리 요소를 놓을 왼쪽 x */
const alignLeft = (a, m, w, itemW) => (a === 'center' ? m + (w - itemW) / 2 : a === 'right' ? m + w - itemW : m);

/** 페이지 번호 "02 / 07" 을 정렬에 맞춰 그림 */
function drawPageNumber(ctx, font, { index, total, m, w, y, size, subColor, a }) {
  textLayer(ctx);
  const num = pad(index);
  const rest = ` / ${pad(total)}`;
  setFont(ctx, font, font.weights.bold, size, 0);
  const numW = ctx.measureText(num).width;
  setFont(ctx, font, font.weights.body, size, 0);
  const restW = ctx.measureText(rest).width;
  const x = alignLeft(a, m, w, numW + restW);
  ctx.textAlign = 'left';
  setFont(ctx, font, font.weights.bold, size, 0);
  ctx.fillStyle = C.accent;
  ctx.fillText(num, x, y);
  setFont(ctx, font, font.weights.body, size, 0);
  ctx.fillStyle = subColor;
  ctx.fillText(rest, x + numW, y);
}

function addTextBox(box) {
  textBoxes.push(box);
  return box.field !== hiddenField;
}

/** 이번 렌더에서 이미지가 그려진 영역: { x, y, w, h, overflowX, overflowY } (캔버스 픽셀) */
let imageFrame = null;

function drawSlide(canvas, slide, { width, height, logo, bodyImages, fonts }) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  ctx.textBaseline = 'middle';
  const s = Math.min(width, height) / 1080;

  if (slide.kind === 'cover') return drawCoverLayout(ctx, width, height, s, fonts, slide);
  if (slide.kind === 'body' && slide.layout === 'schedule') {
    return drawSchedule(ctx, width, height, s, fonts, slide);
  }
  if (slide.kind === 'body' && slide.layout === 'image') {
    return drawImageEmphasis(ctx, width, height, s, fonts, { ...slide, useImage: bodyImages });
  }
  if (slide.kind === 'body' && slide.layout === 'emphasis') {
    return drawEmphasis(ctx, width, height, s, fonts, { ...slide, useImage: bodyImages });
  }
  if (slide.kind === 'body') return drawBody(ctx, width, height, s, fonts, { ...slide, useImage: bodyImages });
  if (slide.layout === 'book') return drawCtaBook(ctx, width, height, s, fonts, slide);
  return drawCta(ctx, width, height, s, fonts, { ...slide, logo });
}

// ── 슬라이드 ──────────────────────────────────

/**
 * 9:16 처럼 아주 긴 카드는 릴스·스토리로 쓰일 수 있어, 아래쪽 캡션·버튼 자리(1080 기준 약 380px)를 비움.
 * 그 외 비율은 0 (지금 모양 그대로)
 */
const TALL_RATIO = 1.6;
const tallBottom = (W, H, s) => (H / W > TALL_RATIO ? 380 * s : 0);

function drawCover(ctx, W, H, s, fonts, { title, credit, image, focus }) {
  fillBehindCutout(ctx, image, 0, 0, W, H);
  if (image) drawImageCover(ctx, image, 0, 0, W, H, focus, true);
  else drawPlaceholder(ctx, 0, 0, W, H, s, fonts.body);

  const shade = ctx.createLinearGradient(0, H * 0.35, 0, H);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.78)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);

  const m = 80 * s;
  const empty = !title.trim();
  const font = fonts.title;
  const fit = fitText(ctx, empty ? PLACEHOLDERS.title : title, {
    font,
    weight: font.weights.heavy,
    maxWidth: W - m * 2,
    maxLines: 3,
    size: 96 * s,
    minSize: 56 * s,
    tracking: -0.03,
    lineHeight: 1.28,
  });
  const lineH = fit.size * 1.28;
  const top = H - m - tallBottom(W, H, s) - fit.lines.length * lineH;

  textLayer(ctx);
  ctx.fillStyle = C.accent;
  ctx.fillRect(alignLeft(align.title, m, W - m * 2, 72 * s), top - 44 * s, 72 * s, 10 * s);

  const showTitle = addTextBox({
    field: 'title', x: m, y: top, w: W - m * 2, h: fit.lines.length * lineH,
    size: fit.size, lineH, weight: font.weights.heavy, family: fontStack(font), color: C.coverText,
    align: align.title, tracking: -0.03, anchor: 'bottom', placeholder: PLACEHOLDERS.title,
  });
  ctx.globalAlpha = empty ? 0.5 : 1;
  ctx.fillStyle = C.coverText;
  if (showTitle) drawLines(ctx, fit, alignX(align.title, m, W - m * 2), top, lineH, align.title);
  ctx.globalAlpha = 1;
  drawCredit(ctx, W, s, credit, { bottom: H - CREDIT_STYLE.aboveSlideBottom * s, m });
  return { overflow: fit.overflow };
}

/** 썸네일 형식에 맞는 그리기 함수로 보냄 */
function drawCoverLayout(ctx, W, H, s, fonts, slide) {
  if (slide.layout === 'center') return drawCoverCenter(ctx, W, H, s, fonts, slide);
  if (slide.layout === 'band') return drawCoverBand(ctx, W, H, s, fonts, slide);
  if (slide.layout === 'box') return drawCoverBox(ctx, W, H, s, fonts, slide);
  if (slide.layout === 'split') return drawCoverSplit(ctx, W, H, s, fonts, slide);
  if (slide.layout === 'collage') return drawCoverCollage(ctx, W, H, s, fonts, slide);
  return drawCover(ctx, W, H, s, fonts, slide);
}

/** 썸네일 제목 크기 맞추기 (네 가지 새 형식 공통) */
function fitCoverTitle(ctx, fonts, title, { maxWidth, maxHeight = Infinity, maxLines, size, minSize, lineHeight }) {
  const font = fonts.title;
  return fitText(ctx, title.trim() ? title : PLACEHOLDERS.title, {
    font, weight: font.weights.heavy, maxWidth, maxHeight, maxLines, size, minSize, tracking: -0.03, lineHeight,
  });
}

/** 강조 막대 + 제목 글자 (편집 영역 등록 포함). top = 첫 줄 위 끝 */
function paintCoverTitle(ctx, fonts, fit, { title, m, w, top, lineH, color, s, bg = null }) {
  textLayer(ctx);
  const font = fonts.title;
  const empty = !title.trim();
  // 강조 막대가 바탕(띠·박스·색면)과 비슷한 색이면 묻히므로 제목 글자색으로 대신 그림
  ctx.fillStyle = bg && contrastRatio(C.accent, bg) < 1.8 ? color : C.accent;
  ctx.fillRect(alignLeft(align.title, m, w, 72 * s), top - 44 * s, 72 * s, 10 * s);
  const show = addTextBox({
    field: 'title', x: m, y: top, w, h: fit.lines.length * lineH,
    size: fit.size, lineH, weight: font.weights.heavy, family: fontStack(font), color,
    align: align.title, tracking: -0.03, anchor: 'top', placeholder: PLACEHOLDERS.title,
  });
  ctx.globalAlpha = empty ? 0.5 : 1;
  ctx.fillStyle = color;
  if (show) drawLines(ctx, fit, alignX(align.title, m, w), top, lineH, align.title);
  ctx.globalAlpha = 1;
}

/** 콜라주용으로 배경을 지운 그림을 다른 형식에서 쓸 때, 빈 곳을 썸네일 면 색으로 채움 */
function fillBehindCutout(ctx, image, x, y, w, h) {
  if (!hasAlpha(image)) return;
  ctx.fillStyle = C.coverPanel;
  ctx.fillRect(x, y, w, h);
}

/** 사진(없으면 자리 표시)을 영역에 채움 */
function paintCoverImage(ctx, s, fonts, image, focus, x, y, w, h) {
  fillBehindCutout(ctx, image, x, y, w, h);
  if (image) drawImageCover(ctx, image, x, y, w, h, focus, true);
  else drawPlaceholder(ctx, x, y, w, h, s, fonts.body);
}

/** 중앙 큰 제목: 사진 전체 + 고른 어두운 덮개 + 가운데 큰 제목 */
function drawCoverCenter(ctx, W, H, s, fonts, { title, credit, image, focus }) {
  paintCoverImage(ctx, s, fonts, image, focus, 0, 0, W, H);
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.fillRect(0, 0, W, H);
  const m = 96 * s;
  const fit = fitCoverTitle(ctx, fonts, title, {
    maxWidth: W - m * 2, maxHeight: H * 0.6, maxLines: 4, size: 112 * s, minSize: 60 * s, lineHeight: 1.24,
  });
  const lineH = fit.size * 1.24;
  const blockH = fit.lines.length * lineH;
  const top = (H - (blockH + 44 * s)) / 2 + 44 * s;
  paintCoverTitle(ctx, fonts, fit, { title, m, w: W - m * 2, top, lineH, color: C.coverText, s });
  drawCredit(ctx, W, s, credit, { bottom: H - CREDIT_STYLE.aboveSlideBottom * s, m });
  return { overflow: fit.overflow };
}

/** 상단 띠: 위쪽 색 띠 안에 제목 + 아래 사진 */
function drawCoverBand(ctx, W, H, s, fonts, { title, credit, image, focus }) {
  const m = 80 * s;
  const fit = fitCoverTitle(ctx, fonts, title, {
    maxWidth: W - m * 2, maxHeight: H * 0.4, maxLines: 3, size: 88 * s, minSize: 52 * s, lineHeight: 1.26,
  });
  const lineH = fit.size * 1.26;
  const blockH = fit.lines.length * lineH;
  const bandH = Math.round(Math.max(H * 0.32, blockH + 44 * s + m * 1.6));
  paintCoverImage(ctx, s, fonts, image, focus, 0, bandH, W, H - bandH);
  ctx.fillStyle = C.coverPanel;
  ctx.fillRect(0, 0, W, bandH);
  const top = (bandH - (blockH + 44 * s)) / 2 + 44 * s;
  paintCoverTitle(ctx, fonts, fit, { title, m, w: W - m * 2, top, lineH, color: contrastText(C.coverPanel), s, bg: C.coverPanel });
  drawCredit(ctx, W, s, credit, { bottom: H - CREDIT_STYLE.aboveSlideBottom * s, m });
  return { overflow: fit.overflow };
}

/** 박스: 사진 전체 위에 색 박스(안쪽 테두리)를 띄우고 그 안에 제목 */
function drawCoverBox(ctx, W, H, s, fonts, { title, credit, image, focus }) {
  paintCoverImage(ctx, s, fonts, image, focus, 0, 0, W, H);
  const bm = 96 * s;
  const pad = 64 * s;
  const boxW = W - bm * 2;
  const fit = fitCoverTitle(ctx, fonts, title, {
    maxWidth: boxW - pad * 2, maxHeight: H * 0.55, maxLines: 4, size: 84 * s, minSize: 48 * s, lineHeight: 1.28,
  });
  const lineH = fit.size * 1.28;
  const blockH = fit.lines.length * lineH;
  const boxH = blockH + 44 * s + pad * 2;
  const boxY = (H - boxH) / 2;
  const ink = contrastText(C.coverPanel);
  ctx.fillStyle = C.coverPanel;
  ctx.fillRect(bm, boxY, boxW, boxH);
  ctx.save();
  ctx.globalAlpha = 0.28;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3 * s;
  const inset = 16 * s;
  ctx.strokeRect(bm + inset, boxY + inset, boxW - inset * 2, boxH - inset * 2);
  ctx.restore();
  paintCoverTitle(ctx, fonts, fit, {
    title, m: bm + pad, w: boxW - pad * 2, top: boxY + pad + 44 * s, lineH, color: ink, s, bg: C.coverPanel,
  });
  drawCredit(ctx, W, s, credit, { bottom: H - CREDIT_STYLE.aboveSlideBottom * s, m: 80 * s });
  return { overflow: fit.overflow };
}

/** 반쪽 색면: 위 사진 + 아래 색 면 위에 제목 */
function drawCoverSplit(ctx, W, H, s, fonts, { title, credit, image, focus }) {
  // 9:16 은 사진을 조금 줄이고, 제목은 아래 캡션 자리 위의 색 면 가운데에 둠
  const tall = tallBottom(W, H, s);
  const imgH = Math.round(H * (tall ? 0.45 : H / W > 1.1 ? 0.55 : 0.5));
  paintCoverImage(ctx, s, fonts, image, focus, 0, 0, W, imgH);
  ctx.fillStyle = C.coverPanel;
  ctx.fillRect(0, imgH, W, H - imgH);
  const m = 88 * s;
  const panelH = H - imgH - tall;
  const fit = fitCoverTitle(ctx, fonts, title, {
    maxWidth: W - m * 2, maxHeight: panelH - m * 2 - 44 * s, maxLines: 3, size: 88 * s, minSize: 50 * s, lineHeight: 1.26,
  });
  const lineH = fit.size * 1.26;
  const blockH = fit.lines.length * lineH;
  const top = imgH + (panelH - (blockH + 44 * s)) / 2 + 44 * s;
  paintCoverTitle(ctx, fonts, fit, { title, m, w: W - m * 2, top, lineH, color: contrastText(C.coverPanel), s, bg: C.coverPanel });
  // 출처: 기본형 본문처럼 사진 아래 끝 바로 위
  drawCredit(ctx, W, s, credit, { bottom: imgH - CREDIT_STYLE.aboveImageBottom * s, m });
  return { overflow: fit.overflow };
}

/**
 * 콜라주: 썸네일 면 색 배경 + 포인트 색 도형 + 오려낸 주인공(망점) + 제목 조각.
 * 배경이 복잡해 오릴 수 없는 사진과 픽셀아트는 찢은 종이 모양으로 붙임
 */
function drawCoverCollage(ctx, W, H, s, fonts, { title, credit, image, focus, seed = 0, photoColor = false }) {
  const m = 56 * s;
  const w = W - m * 2;
  const tall = tallBottom(W, H, s);
  const top = tall ? 240 * s : m; // 9:16 은 위쪽 계정명 자리도 비움
  const bottom = H - tall - 84 * s; // 아래는 출처 자리
  const flip = seed % 2 === 1;      // 다시 섞으면 좌우가 바뀜
  const empty = !title.trim();
  const fit = layoutCollage(ctx, parseRich((empty ? PLACEHOLDERS.title : title).replace(/\r/g, '')), {
    titleFont: fonts.title, seed, accent: C.accent, w, s, flip,
    max: (bottom - top) * 0.52,
  });
  const topEnd = top + fit.h;
  const editing = hiddenField === 'title';

  ctx.fillStyle = C.coverPanel;
  ctx.fillRect(0, 0, W, H);
  const pixel = isPixel(image);
  const cut = pixel ? null : cutoutOf(image);

  if (cut || !image) {
    drawCollageShape(ctx, W, s, { seed, flip, top: topEnd - 90 * s, bottom: H - tall });
    if (!image) {
      setFont(ctx, fonts.body, fonts.body.weights.body, 28 * s, 0);
      ctx.textAlign = 'center';
      ctx.fillStyle = contrastText(C.accent);
      ctx.fillText(PLACEHOLDERS.image, W / 2, (topEnd + bottom) / 2);
    }
    if (cut) drawCutout(ctx, W, H, s, cut, { focus, color: photoColor, from: topEnd - 56 * s, to: bottom });
  } else {
    drawTornPhoto(ctx, W, s, fonts, { image, focus, seed, color: photoColor || pixel, pixel, top: topEnd - Math.max(40 * s, fit.lastH * 0.8), bottom });
  }
  // 제목은 늘 그림 위에: 그림을 끌어 옮겨도 글자를 가리지 않음
  textLayer(ctx);
  if (!editing) {
    ctx.globalAlpha = empty ? 0.5 : 1;
    for (const p of fit.pieces) drawPiece(ctx, p, m, top, s, contrastText(p.paper));
    ctx.globalAlpha = 1;
  }

  const font = fonts.title;
  const edit = fitCoverTitle(ctx, fonts, title, { maxWidth: w, maxLines: 4, size: 72 * s, minSize: 48 * s, lineHeight: 1.3 });
  const lineH = edit.size * 1.3;
  addTextBox({
    field: 'title', x: m, y: top, w, h: fit.h,
    size: edit.size, lineH, weight: font.weights.heavy, family: fontStack(font), color: '#1D1D1F',
    align: align.title, tracking: -0.03, anchor: 'top', placeholder: PLACEHOLDERS.title,
  });
  if (editing) {
    // 고치는 동안에는 조각 대신 흰 종이 위에 평범한 글로 보여줌
    const pad = 28 * s;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(m - pad, top - pad, w + pad * 2, Math.max(fit.h, edit.lines.length * lineH) + pad * 2);
  }
  const creditBottom = H - CREDIT_STYLE.aboveSlideBottom * s;
  const label = creditLabel(credit);
  if (cut && label) {
    // 망점 위에서는 작은 글자가 안 보여서 흰 종이를 깜
    const size = CREDIT_STYLE.size * s;
    ctx.font = `700 ${size}px ${fontStack(CREDIT_FONT)}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    const cw = Math.min(W - 160 * s, ctx.measureText(label).width);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(alignLeft(align.credit, 80 * s, W - 160 * s, cw) - 8 * s, creditBottom - size * 1.4, cw + 16 * s, size * 1.6);
  }
  drawCredit(ctx, W, s, credit, { bottom: creditBottom, m: 80 * s });
  return { overflow: fit.overflow, uncut: Boolean(image && !cut && !pixel) };
}

/** 주인공 뒤의 포인트 색 도형: 다시 섞을 때마다 원 · 원 · 찢은 색종이 */
function drawCollageShape(ctx, W, s, { seed, flip, top, bottom }) {
  const d = Math.min(W * 0.82, (bottom - top) * 0.96);
  ctx.save();
  ctx.translate(W / 2 + (flip ? 30 : -30) * s, top + d / 2);
  ctx.fillStyle = C.accent;
  if (seed % 3 === 2) {
    ctx.rotate(flip ? 0.07 : -0.07);
    tornPath(ctx, W * 0.86, d * 0.9, { seed, n: 904, depth: 20 * s, step: 26 * s });
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, d / 2, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.restore();
}

/** 오린 주인공. 아래가 잘린 그림(손·상반신)은 카드 바닥에 붙이고, 아니면 남는 자리 가운데에 */
function drawCutout(ctx, W, H, s, cut, { focus, color, from, to }) {
  const ratio = cut.canvas.width / cut.canvas.height;
  const border = Math.max(2, Math.round(13 * s));
  const floor = cut.touchBottom ? H + border : to;
  const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, focus?.zoom ?? 1));
  const base = Math.min(W * 0.94, (floor - from) * ratio);
  const st = cutoutSticker(cut, { w: base * zoom, border, pitch: Math.max(4, 7 * s), color });
  const baseY = cut.touchBottom ? floor - st.h : (from + floor - st.h) / 2;
  // 어느 쪽으로든 자유롭게 옮길 수 있게, 움직이는 범위를 크기와 상관없이 정함
  const rangeX = W * 0.9;
  const rangeY = H * 0.7;
  const x = (W - st.w) / 2 + rangeX * (clamp01(focus?.x ?? 0.5) - 0.5);
  const y = baseY + rangeY * (clamp01(focus?.y ?? 0.5) - 0.5);
  ctx.save();
  paperShadow(ctx, s);
  ctx.drawImage(st.canvas, Math.round(x - st.pad), Math.round(y - st.pad));
  ctx.restore();
  imageFrame = { x: 0, y: from, w: W, h: H - from, overflowX: -rangeX, overflowY: -rangeY, zoom };
}

/** 찢은 종이 모양으로 붙인 사진. 픽셀아트는 칸이 비뚤어지지 않게 반듯하게 */
function drawTornPhoto(ctx, W, s, fonts, { image, focus, seed, color, pixel, top, bottom }) {
  const px = Math.round(64 * s);
  const py = Math.round(top);
  const pw = Math.round(W - px * 2);
  const ph = Math.round(bottom - py);
  ctx.save();
  ctx.translate(px + pw / 2, py + ph / 2);
  if (!pixel) ctx.rotate((seed % 2 ? 1 : -1) * 0.022);
  tornPath(ctx, pw + 30 * s, ph + 30 * s, { seed, n: 902, depth: 14 * s, step: 22 * s });
  paperShadow(ctx, s);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  tornPath(ctx, pw, ph, { seed, n: 903, depth: 14 * s, step: 18 * s });
  ctx.clip();
  ctx.drawImage(collagePhoto(s, fonts, image, focus, pw, ph, color), -pw / 2, -ph / 2);
  ctx.restore();
  if (imageFrame) imageFrame = { ...imageFrame, x: px, y: py };
}

/** 콜라주에 붙일 w×h 사진(없으면 자리 표시). color 가 아니면 흑백으로 */
function collagePhoto(s, fonts, image, focus, w, h, color) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  const g = c.getContext('2d');
  g.textBaseline = 'middle';
  paintCoverImage(g, s, fonts, image, focus, 0, 0, w, h);
  if (color) return c;
  g.globalCompositeOperation = 'saturation';
  g.fillStyle = '#808080';
  g.fillRect(0, 0, w, h);
  return c;
}

function drawBody(ctx, W, H, s, fonts, { text, credit, image, focus, index, total, useImage }) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  const font = fonts.body;

  const m = 88 * s;
  let areaTop = 0;
  if (useImage) {
    const imgH = Math.round(H * (H / W > 1.1 ? 0.54 : 0.5));
    if (image) drawImageCover(ctx, image, 0, 0, W, imgH, focus, true);
    else drawPlaceholder(ctx, 0, 0, W, imgH, s, font);
    areaTop = imgH;
  }

  // 페이지 번호 "02 / 07"
  const pageSize = 30 * s;
  const pageY = areaTop + (useImage ? 64 * s : m) + pageSize / 2;
  drawPageNumber(ctx, font, { index, total, m, w: W - m * 2, y: pageY, size: pageSize, subColor: C.sub, a: align.body });

  // 본문
  const textTop = pageY + pageSize / 2 + 40 * s;
  const textBottom = H - m;
  const empty = !text.trim();
  const base = {
    font,
    weight: font.weights.body,
    maxWidth: W - m * 2,
    maxHeight: textBottom - textTop,
    tracking: -0.02,
    lineHeight: 1.55,
  };
  let fit = fitText(ctx, empty ? PLACEHOLDERS.body : text, {
    ...base,
    maxLines: 3,
    size: (useImage ? 50 : 62) * s,
    minSize: (useImage ? 40 : 48) * s,
  });
  let overflow = false;
  if (fit.overflow) {
    // 가독성 하한까지 줄여도 3줄에 안 들어가면 4줄까지 허용하고 경고 표시
    overflow = true;
    fit = fitText(ctx, text, { ...base, maxLines: 4, size: fit.size, minSize: 30 * s });
  }

  const lineH = fit.size * 1.55;
  const blockH = fit.lines.length * lineH;
  const y = useImage
    ? textTop + Math.max(0, (textBottom - textTop - blockH) / 2) * 0.6
    : Math.max(textTop, (H - blockH) / 2);

  const showText = addTextBox({
    field: 'text', x: m, y, w: W - m * 2, h: blockH,
    size: fit.size, lineH, weight: font.weights.body, family: fontStack(font), color: C.text,
    align: align.body, tracking: -0.02, anchor: 'top', placeholder: PLACEHOLDERS.body,
  });
  ctx.globalAlpha = empty ? 0.35 : 1;
  ctx.fillStyle = C.text;
  if (showText) drawLines(ctx, fit, alignX(align.body, m, W - m * 2), y, lineH, align.body);
  ctx.globalAlpha = 1;
  drawCredit(ctx, W, s, credit, {
    bottom: useImage ? areaTop - CREDIT_STYLE.aboveImageBottom * s : H - CREDIT_STYLE.aboveSlideBottom * s, m,
  });
  return { overflow: overflow || fit.overflow };
}

/** 텍스트 강조형: 흐리게 처리한 배경 이미지 + 검은색 80% 덮개 + 흰 글씨 (권장 200자) */
/**
 * 텍스트 강조형 덮개 진하기: 흐린 배경의 밝은 부분(상위 10%) 밝기를 재서
 * 흰 글자와 대비 4.5:1 이 나오는 최소한만 어둡게 (EMPHASIS_STYLE.overlayMin~Max 사이)
 */
function autoOverlay(ctx, W, H) {
  const { overlayMin, overlayMax } = EMPHASIS_STYLE;
  try {
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = Math.max(1, Math.round((48 * H) / W));
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(ctx.canvas, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const lin = (v) => { const t = v / 255; return t <= 0.03928 ? t / 12.92 : ((t + 0.055) / 1.055) ** 2.4; };
    const lums = [];
    for (let i = 0; i < d.length; i += 4) lums.push(0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]));
    lums.sort((a, b) => a - b);
    const bright = lums[Math.floor(lums.length * 0.9)] ?? 1;
    // (1-a)·L + 0.05 ≤ 1.05 / 4.5  →  a ≥ 1 - 0.1833 / L
    const need = bright > 0 ? 1 - 0.1833 / bright : 0;
    return Math.min(overlayMax, Math.max(overlayMin, need));
  } catch {
    return overlayMax;
  }
}

function drawEmphasis(ctx, W, H, s, fonts, { text, credit, image, focus, index, total, useImage }) {
  const font = fonts.body;
  if (!useImage) {
    ctx.fillStyle = C.text;
    ctx.fillRect(0, 0, W, H);
  } else if (image) {
    drawBlurredCover(ctx, image, W, H, EMPHASIS_STYLE.blur * s, focus);
  } else {
    drawPlaceholder(ctx, 0, 0, W, H, s, font, false);
  }
  ctx.fillStyle = useImage && image ? `rgba(0, 0, 0, ${autoOverlay(ctx, W, H).toFixed(3)})` : EMPHASIS_STYLE.overlay;
  ctx.fillRect(0, 0, W, H);

  const m = 96 * s;

  // 페이지 번호
  const pageSize = 30 * s;
  const pageY = m + pageSize / 2;
  drawPageNumber(ctx, font, {
    index, total, m, w: W - m * 2, y: pageY, size: pageSize, subColor: 'rgba(255,255,255,0.55)', a: align.body,
  });

  // 본문
  const textTop = pageY + pageSize / 2 + 48 * s;
  const textBottom = H - m;
  const empty = !text.trim();
  const base = {
    font,
    weight: font.weights.body,
    maxWidth: W - m * 2,
    maxHeight: textBottom - textTop,
    tracking: -0.02,
    lineHeight: 1.6,
  };
  let fit = fitText(ctx, empty ? PLACEHOLDERS.body : text, { ...base, maxLines: 8, size: 52 * s, minSize: 38 * s });
  let overflow = false;
  if (fit.overflow) {
    overflow = true;
    fit = fitText(ctx, text, { ...base, maxLines: 12, size: fit.size, minSize: 30 * s });
  }

  const lineH = fit.size * 1.6;
  const blockH = fit.lines.length * lineH;
  const y = Math.max(textTop, textTop + (textBottom - textTop - blockH) / 2);

  const showText = addTextBox({
    field: 'text', x: m, y, w: W - m * 2, h: blockH,
    size: fit.size, lineH, weight: font.weights.body, family: fontStack(font), color: '#FFFFFF',
    align: align.body, tracking: -0.02, anchor: 'top', placeholder: PLACEHOLDERS.body,
  });
  ctx.globalAlpha = empty ? 0.45 : 1;
  ctx.fillStyle = '#FFFFFF';
  if (showText) drawLines(ctx, fit, alignX(align.body, m, W - m * 2), y, lineH, align.body);
  ctx.globalAlpha = 1;
  drawCredit(ctx, W, s, credit, { bottom: H - CREDIT_STYLE.aboveSlideBottom * s, m });
  return { overflow: overflow || fit.overflow };
}

/**
 * 이미지 강조형: 이미지가 카드 전체를 채우고, 글자는 상단·중단·하단 중 한 곳에.
 *  - 그림자: 흰 글자 + 은은한 그림자
 *  - 띠: 줄마다 본문 배경색 띠, 글자색은 본문 글자색(대비가 모자라면 자동)
 * 페이지 번호·출처 위치는 텍스트 강조형과 같음
 */
function drawImageEmphasis(ctx, W, H, s, fonts, {
  text, credit, image, focus, index, total, useImage, textPos = 'bottom', textStyle = 'shadow',
}) {
  const font = fonts.body;
  if (useImage && image) drawImageCover(ctx, image, 0, 0, W, H, focus, true);
  else if (useImage) drawPlaceholder(ctx, 0, 0, W, H, s, font);
  else { ctx.fillStyle = C.text; ctx.fillRect(0, 0, W, H); }

  const m = 96 * s;
  const band = textStyle === 'band';
  const shadow = (on) => {
    ctx.shadowColor = on ? 'rgba(0, 0, 0, 0.45)' : 'transparent';
    ctx.shadowBlur = on ? 18 * s : 0;
    ctx.shadowOffsetY = on ? 2 * s : 0;
  };

  // 페이지 번호 (텍스트 강조형과 같은 자리)
  const pageSize = 30 * s;
  const pageY = m + pageSize / 2;
  ctx.save();
  shadow(true);
  drawPageNumber(ctx, font, {
    index, total, m, w: W - m * 2, y: pageY, size: pageSize, subColor: 'rgba(255,255,255,0.8)', a: align.body,
  });
  ctx.restore();

  // 본문
  const empty = !text.trim();
  const zoneTop = pageY + pageSize / 2 + 48 * s;
  const zoneBottom = H - CREDIT_STYLE.aboveSlideBottom * s - 70 * s; // 출처 위
  let fit = fitText(ctx, empty ? PLACEHOLDERS.body : text, {
    font, weight: font.weights.body, maxWidth: W - m * 2, maxHeight: (zoneBottom - zoneTop) * 0.6,
    maxLines: 5, size: 54 * s, minSize: 38 * s, tracking: -0.02, lineHeight: 1.55,
  });
  const lineH = fit.size * 1.55;
  const blockH = fit.lines.length * lineH;
  const y = textPos === 'top' ? zoneTop
    : textPos === 'middle' ? (H - blockH) / 2
      : zoneBottom - blockH;

  const textColor = band ? (contrastRatio(C.text, C.bg) >= 4.5 ? C.text : contrastText(C.bg)) : '#FFFFFF';
  const showText = addTextBox({
    field: 'text', x: m, y, w: W - m * 2, h: blockH,
    size: fit.size, lineH, weight: font.weights.body, family: fontStack(font), color: textColor,
    align: align.body, tracking: -0.02, anchor: 'top', placeholder: PLACEHOLDERS.body,
  });
  if (showText) {
    ctx.save();
    ctx.globalAlpha = empty ? 0.55 : 1;
    if (band) {
      // 줄마다 띠: 본문 전체를 형광펜처럼 칠하되 색은 본문 배경색 (직접 넣은 형광펜은 구분되지 않음)
      const banded = { ...fit, lines: fit.lines.map((line) => line.map((p) => ({ ...p, mark: true }))) };
      const keep = C;
      C = { ...C, mark: C.bg };
      ctx.fillStyle = textColor;
      drawLines(ctx, banded, alignX(align.body, m, W - m * 2), y, lineH, align.body);
      C = keep;
    } else {
      shadow(true);
      ctx.fillStyle = '#FFFFFF';
      drawLines(ctx, fit, alignX(align.body, m, W - m * 2), y, lineH, align.body);
    }
    ctx.restore();
  }
  ctx.save();
  shadow(!band);
  drawCredit(ctx, W, s, credit, { bottom: H - CREDIT_STYLE.aboveSlideBottom * s, m });
  ctx.restore();
  return { overflow: fit.overflow };
}

/**
 * 일정 공지: 왼쪽 색 띠에 항목(오른쪽 정렬, 흰 글씨), 오른쪽에 일정, 아래에 * 캡션.
 * 일정 칸의 둘째 줄부터는 회색 보조 문구, **굵게** 표시 지원.
 * 모든 줄이 들어갈 때까지 표 전체 글자 크기를 함께 줄입니다(줄바꿈은 입력한 그대로).
 */
function drawSchedule(ctx, W, H, s, fonts, { schedule: sc }) {
  const font = fonts.body;
  textBoxes.push({ field: 'schedule', x: 0, y: 0, w: W, h: H });
  const bandW = Math.round(W * 0.27);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = sc.bandColor;
  ctx.fillRect(0, 0, bandW, H);
  textLayer(ctx);

  const rows = sc.rows.filter((r) => r.label.trim() || r.value.trim());
  const captions = sc.captions.split('\n').map((t) => t.trim()).filter(Boolean);
  const m = 90 * s;
  const labelRight = bandW - 36 * s;
  const labelMaxW = bandW - 56 * s;
  const valueX = bandW + 52 * s;
  const valueMaxW = W - valueX - 60 * s;
  const weights = {
    primary: font.weights.body, primaryBold: font.weights.heavy,
    secondary: 400, secondaryBold: font.weights.bold,
  };

  if (!rows.length && !captions.length) {
    setFont(ctx, font, weights.primary, 36 * s, 0);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(29,29,31,0.35)';
    ctx.fillText('항목과 일정을 입력하세요', valueX, H / 2);
    return { overflow: false };
  }

  const layoutAt = (k) => {
    const size = 38 * s * k;
    const sub = 33 * s * k;
    const cap = 25 * s * k;
    const lhP = size * 1.5;
    const lhS = sub * 1.5;
    const lhC = cap * 1.55;
    const rowGap = 40 * s * k;
    let fits = true;
    let y = 0;
    const items = rows.map((row) => {
      setFont(ctx, font, font.weights.bold, size, -0.01);
      if (ctx.measureText(row.label).width > labelMaxW) fits = false;
      const lines = row.value.split('\n').map((line, li) => {
        const primary = li === 0;
        const segs = parseSegments(line);
        const fontSize = primary ? size : sub;
        const width = measureSegments(ctx, font, segs, fontSize,
          primary ? weights.primary : weights.secondary, primary ? weights.primaryBold : weights.secondaryBold);
        if (width > valueMaxW) fits = false;
        return { segs, primary, fontSize, h: primary ? lhP : lhS };
      });
      const item = { row, lines, y, size };
      y += lines.reduce((sum, l) => sum + l.h, 0) + rowGap;
      return item;
    });
    if (items.length) y -= rowGap;

    setFont(ctx, font, weights.secondary, cap, -0.01);
    const indent = ctx.measureText('* ').width;
    const capItems = [];
    if (captions.length) {
      y += (items.length ? 64 : 0) * s * k;
      for (const text of captions) {
        const lines = wrapLines(ctx, text, valueMaxW - indent);
        capItems.push({ lines, y });
        y += lines.length * lhC + 14 * s * k;
      }
      y -= 14 * s * k;
    }
    if (y > H - m * 2) fits = false;
    return { fits, total: y, items, capItems, cap, lhC, indent };
  };

  let k = 1;
  let layout = layoutAt(k);
  while (!layout.fits && k > 0.55) {
    k -= 0.04;
    layout = layoutAt(k);
  }

  const top = (H - layout.total) / 2;
  for (const item of layout.items) {
    // 항목: 첫 줄 높이에 맞춰 오른쪽 정렬
    setFont(ctx, font, font.weights.bold, item.size, -0.01);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(item.row.label, labelRight, top + item.y + item.lines[0].h / 2);

    let cy = top + item.y;
    for (const line of item.lines) {
      drawSegments(ctx, font, line.segs, valueX, cy + line.h / 2, line.fontSize, line.primary
        ? { base: weights.primary, bold: weights.primaryBold, color: C.text, boldColor: C.text }
        : { base: weights.secondary, bold: weights.secondaryBold, color: '#6B6B6B', boldColor: C.text });
      cy += line.h;
    }
  }

  setFont(ctx, font, weights.secondary, layout.cap, -0.01);
  ctx.textAlign = 'left';
  ctx.fillStyle = sc.captionColor;
  for (const capItem of layout.capItems) {
    const y0 = top + capItem.y;
    ctx.fillText('*', valueX, y0 + layout.lhC / 2);
    capItem.lines.forEach((line, i) => {
      ctx.fillText(line, valueX + layout.indent, y0 + layout.lhC * i + layout.lhC / 2);
    });
  }
  return { overflow: !layout.fits };
}

/** "평화방송 **오수진** 진행" → [{text, bold}] */
function parseSegments(line) {
  return line.split('**').map((text, i) => ({ text, bold: i % 2 === 1 })).filter((seg) => seg.text);
}

function measureSegments(ctx, font, segs, size, base, bold) {
  return segs.reduce((sum, seg) => {
    setFont(ctx, font, seg.bold ? bold : base, size, -0.01);
    return sum + ctx.measureText(seg.text).width;
  }, 0);
}

function drawSegments(ctx, font, segs, x, y, size, style) {
  ctx.textAlign = 'left';
  let cx = x;
  for (const seg of segs) {
    setFont(ctx, font, seg.bold ? style.bold : style.base, size, -0.01);
    ctx.fillStyle = seg.bold ? style.boldColor : style.color;
    ctx.fillText(seg.text, cx, y);
    cx += ctx.measureText(seg.text).width;
  }
}

/**
 * 도서소개 CTA: 위쪽은 비워 두고(도서 표지 PNG를 스티커로 붙이는 자리), 문구는
 * 로고형 CTA에서 문구만 있을 때 자리보다 350px(1080 기준) 아래에 놓임
 */
function drawCtaBook(ctx, W, H, s, fonts, { text, account = '' }) {
  ctx.fillStyle = C.ctaBg;
  ctx.fillRect(0, 0, W, H);
  const font = fonts.title;
  const m = 96 * s;
  const fit = fitText(ctx, text.trim() || PLACEHOLDERS.cta, {
    font, weight: font.weights.bold, maxWidth: W - m * 2, maxLines: 3, size: 60 * s, minSize: 36 * s, tracking: -0.02, lineHeight: 1.4,
  });
  const lineH = fit.size * 1.4;
  const textH = fit.lines.length * lineH;
  const top = Math.min((H - textH) / 2 + 350 * s, H - m * 0.8 - textH);

  const showCta = addTextBox({
    field: 'cta', x: m, y: top, w: W - m * 2, h: textH,
    size: fit.size, lineH, weight: font.weights.bold, family: fontStack(font), color: C.ctaText,
    align: align.cta, tracking: -0.02, anchor: 'top', placeholder: PLACEHOLDERS.cta,
  });
  ctx.fillStyle = C.ctaText;
  ctx.textBaseline = 'middle';
  if (showCta) drawLines(ctx, fit, alignX(align.cta, m, W - m * 2), top, lineH, align.cta);
  if (account.trim()) drawAccount(ctx, W, s, fonts, account.trim(), m, top + textH + 20 * s);
  return { overflow: fit.overflow };
}

/** 계정 이름 (형광펜 띠). y 는 위쪽 끝 */
function drawAccount(ctx, W, s, fonts, acct, m, y) {
  const bf = fonts.body;
  const acctSize = 40 * s;
  let size = acctSize;
  setFont(ctx, bf, bf.weights.body, size, 0);
  let w = ctx.measureText(acct).width;
  if (w > W - m * 2) {
    size *= (W - m * 2) / w;
    setFont(ctx, bf, bf.weights.body, size, 0);
    w = ctx.measureText(acct).width;
  }
  const acctFit = {
    style: { font: bf, weight: bf.weights.body, boldWeight: bf.weights.body, size, tracking: 0 },
    lines: [[{ text: acct, w, mark: true }]],
  };
  ctx.textBaseline = 'middle';
  ctx.fillStyle = C.ctaText;
  drawLines(ctx, acctFit, alignX(align.cta, m, W - m * 2), y + (acctSize * 1.2 - size * 1.2) / 2, size * 1.2, align.cta);
}

function drawCta(ctx, W, H, s, fonts, { text, logo, account = '' }) {
  ctx.fillStyle = C.ctaBg;
  ctx.fillRect(0, 0, W, H);
  const font = fonts.title;

  const m = 96 * s;
  const fit = fitText(ctx, text.trim() || PLACEHOLDERS.cta, {
    font,
    weight: font.weights.bold,
    maxWidth: W - m * 2,
    maxLines: 4,
    size: 68 * s,
    minSize: 40 * s,
    tracking: -0.02,
    lineHeight: 1.4,
  });
  const lineH = fit.size * 1.4;
  const textH = fit.lines.length * lineH;

  let logoW = 0;
  let logoH = 0;
  if (logo) {
    logoH = 190 * s;
    logoW = (logo.naturalWidth / logo.naturalHeight) * logoH;
    const maxLogoW = W * 0.5;
    if (logoW > maxLogoW) {
      logoH *= maxLogoW / logoW;
      logoW = maxLogoW;
    }
  }
  const gap = 80 * s;
  // 계정 이름: 로고 아래 20px, 본문 폰트 40px (로고가 없으면 로고 자리에)
  const acct = account.trim();
  const acctSize = 40 * s;
  const acctGap = logo ? 20 * s : 0;
  const acctH = acct ? acctGap + acctSize * 1.2 : 0;
  const total = textH + (logo || acct ? gap + logoH + acctH : 0);
  const top = (H - total) / 2;

  const showCta = addTextBox({
    field: 'cta', x: m, y: top, w: W - m * 2, h: textH,
    size: fit.size, lineH, weight: font.weights.bold, family: fontStack(font), color: C.ctaText,
    align: align.cta, tracking: -0.02, anchor: 'top', placeholder: PLACEHOLDERS.cta,
  });
  ctx.fillStyle = C.ctaText;
  if (showCta) drawLines(ctx, fit, alignX(align.cta, m, W - m * 2), top, lineH, align.cta);

  if (logo) ctx.drawImage(logo, alignLeft(align.cta, m, W - m * 2, logoW), top + textH + gap, logoW, logoH);
  if (acct) {
    // 본문 형광펜과 같은 띠를 깔아 그림 (릴스에서는 형광펜 칠하기 효과도 같이 적용)
    drawAccount(ctx, W, s, fonts, acct, m, top + textH + gap + logoH + acctGap);
  } else if (!logo) {
    setFont(ctx, font, font.weights.heavy, 44 * s, 0.02);
    ctx.textAlign = align.cta;
    ctx.fillText(BRAND.name, alignX(align.cta, m, W - m * 2), top + textH + gap + 22 * s);
  }
  return { overflow: fit.overflow };
}

// ── 텍스트 ─────────────────────────────────────

function setFont(ctx, font, weight, size, tracking, italic = false) {
  // 한글 폰트엔 이탤릭 글꼴이 없어서 italic 이면 브라우저가 글자를 기울여 흉내 냄 (가짜 이탤릭)
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${fontStack(font)}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(tracking * size).toFixed(2)}px`;
}

/** 꾸밈 없는 단순 줄바꿈 (일정 공지 캡션용). 어절 단위, 긴 어절은 글자 단위로 자름 */
function wrapLines(ctx, text, maxWidth) {
  const lines = [];
  for (const para of text.replace(/\r/g, '').split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      if (ctx.measureText(word).width <= maxWidth) {
        line = word;
        continue;
      }
      line = '';
      for (const ch of word) {
        if (line && ctx.measureText(line + ch).width > maxWidth) {
          lines.push(line);
          line = ch;
        } else line += ch;
      }
    }
    lines.push(line);
  }
  return lines;
}

// ── 출처 표기 ────────────────────────────────

/** 출처 문구: 비어 있으면 null, 있으면 앞에 ⓒ (이미 ⓒ/© 로 시작하면 그대로) */
export function creditLabel(raw, mark = creditMark) {
  const text = (raw ?? '').trim();
  if (!text) return null;
  if (!mark) return text; // 출처 칸에서 ⓒ를 지운 장
  return /^[ⓒ©]/.test(text) ? text : `ⓒ${text}`;
}
/** 이번에 그리는 장의 출처에 ⓒ를 붙일지 (출처 칸에서 백스페이스로 끌 수 있음) */
let creditMark = true;

/**
 * 출처를 정해진 높이(글자 아래 끝 = bottom)에 그림. 폰트는 Noto Sans KR Bold 고정.
 * 글자색은 그 자리에 이미 그려진 픽셀(사진·배경)의 평균 밝기를 읽어 검정/흰색 자동.
 */
function drawCredit(ctx, W, s, raw, { bottom, m }) {
  textLayer(ctx);
  const label = creditLabel(raw);
  if (!label) return;
  const maxW = W - m * 2;
  let size = CREDIT_STYLE.size * s;
  const setCreditFont = () => {
    ctx.font = `700 ${size}px ${fontStack(CREDIT_FONT)}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  };
  setCreditFont();
  // 너무 길면 한 줄에 들어가게 줄임
  while (ctx.measureText(label).width > maxW && size > 10 * s) {
    size -= 1;
    setCreditFont();
  }
  const w = ctx.measureText(label).width;
  const x = alignLeft(align.credit, m, maxW, w);
  const top = bottom - size * 1.25;

  let color = '#FFFFFF';
  try {
    const sx = Math.max(0, Math.floor(x));
    const sy = Math.max(0, Math.floor(top));
    const data = ctx.getImageData(sx, sy, Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(bottom - top))).data;
    let r = 0;
    let g = 0;
    let b = 0;
    const n = data.length / 4;
    for (let i = 0; i < data.length; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2]; }
    const hex = `#${[r, g, b].map((v) => Math.round(v / n).toString(16).padStart(2, '0')).join('')}`;
    color = contrastText(hex);
  } catch { /* 픽셀을 읽을 수 없으면 흰색 */ }

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = color;
  ctx.fillText(label, x, bottom);
  ctx.restore();
}

// ── 꾸밈 글자: **굵게**, ==형광펜== ─────────────

/** "**굵게**", "==형광펜==" 표시를 읽어 조각으로 나눔 (표시가 닫히지 않으면 끝까지 적용) */
function parseRich(text) {
  const runs = [];
  let bold = false;
  let mark = false;
  let italic = false;
  let buf = '';
  for (let i = 0; i < text.length;) {
    const two = text.slice(i, i + 2);
    if (two === '**' || two === '==' || two === '__') {
      if (buf) runs.push({ text: buf, bold, mark, italic });
      buf = '';
      if (two === '**') bold = !bold;
      else if (two === '==') mark = !mark;
      else italic = !italic;
      i += 2;
      continue;
    }
    buf += text[i];
    i += 1;
  }
  if (buf) runs.push({ text: buf, bold, mark, italic });
  return runs;
}

/** 꾸밈 표시를 뺀 순수 글자 (글자 수 세기 등) */
export const plainText = (text) => text.replace(/\*\*|==|__/g, '');

/**
 * 어절(띄어쓰기) 단위로 줄바꿈. 한 어절이 너무 길면 글자 단위로 자름.
 * 줄 = [{ text, bold, mark, w }] 조각 배열
 */
function wrapRich(ctx, text, maxWidth, style) {
  const measure = (piece) => {
    setFont(ctx, style.font, piece.bold ? style.boldWeight : style.weight, style.size, style.tracking, piece.italic);
    return ctx.measureText(piece.text).width;
  };
  const piece = (text, from) => {
    const p = { text, bold: from.bold, mark: from.mark, italic: from.italic };
    p.w = measure(p);
    return p;
  };

  // 줄바꿈(\n) 기준으로 문단 나누기 (꾸밈 상태는 이어짐)
  const paragraphs = [[]];
  for (const run of parseRich(text.replace(/\r/g, ''))) {
    run.text.split('\n').forEach((part, i) => {
      if (i > 0) paragraphs.push([]);
      if (part) paragraphs[paragraphs.length - 1].push({ ...run, text: part });
    });
  }

  const lines = [];
  for (const runs of paragraphs) {
    // 띄어쓰기로 어절 묶음 만들기: 어절 안에서도 꾸밈이 바뀔 수 있어 조각 배열로 둠
    const groups = [];
    let group = null;
    let space = null;
    for (const run of runs) {
      for (const token of run.text.split(/(\s+)/)) {
        if (!token) continue;
        if (/^\s+$/.test(token)) {
          if (group) { groups.push(group); group = null; }
          space = piece(' ', run);
        } else {
          if (!group) group = { space: groups.length || lines.length ? space : null, pieces: [], w: 0 };
          const p = piece(token, run);
          group.pieces.push(p);
          group.w += p.w;
        }
      }
    }
    if (group) groups.push(group);

    let line = [];
    let lineW = 0;
    for (const g of groups) {
      const sp = line.length && g.space ? g.space : null;
      const addW = (sp ? sp.w : 0) + g.w;
      if (lineW + addW <= maxWidth) {
        if (sp) line.push(sp);
        line.push(...g.pieces);
        lineW += addW;
        continue;
      }
      if (line.length) lines.push(line);
      line = [];
      lineW = 0;
      if (g.w <= maxWidth) {
        line = [...g.pieces];
        lineW = g.w;
        continue;
      }
      // 한 어절이 줄보다 길면 글자 단위로 자르기
      for (const p of g.pieces) {
        for (const ch of p.text) {
          const c = piece(ch, p);
          if (line.length && lineW + c.w > maxWidth) {
            lines.push(line);
            line = [];
            lineW = 0;
          }
          line.push(c);
          lineW += c.w;
        }
      }
    }
    lines.push(line);
  }
  return lines;
}

/** 지정 줄 수·높이 안에 들어갈 때까지 글자 크기를 줄입니다. */
function fitText(ctx, text, { font, weight, maxWidth, maxHeight = Infinity, maxLines, size, minSize, tracking, lineHeight }) {
  const step = Math.max(1, size * 0.03);
  const boldWeight = Math.max(weight, font.weights.heavy);
  let current = size;
  for (;;) {
    const style = { font, weight, boldWeight, size: current, tracking };
    const lines = wrapRich(ctx, text, maxWidth, style);
    const fits = lines.length <= maxLines && lines.length * current * lineHeight <= maxHeight;
    if (fits || current <= minSize) {
      return { lines, size: current, overflow: !fits, style };
    }
    current = Math.max(minSize, current - step);
  }
}

/**
 * 줄을 정렬에 맞춰 그림. 형광펜 조각은 강조 색 띠를 먼저 깔고,
 * 그 위 글자 색은 띠 색과의 대비를 계산해 검정/흰색 중 잘 보이는 쪽으로 자동 선택.
 */
function drawLines(ctx, fit, x, top, lineH, align) {
  textLayer(ctx);
  const { style } = fit;
  const baseColor = ctx.fillStyle;
  const markText = contrastText(C.mark);
  const padX = style.size * 0.14;
  const barH = style.size * 1.22;
  ctx.textAlign = 'left';
  // 형광펜 바로 옆에 글자가 띄어쓰기 없이 붙으면(예: "압둘자바도") 그쪽 띠 여백을 절반으로 줄이고
  // 붙은 글자를 그만큼 띄움 → 띠가 옆 글자를 덮지 않음
  const tight = padX / 2;
  const attached = (a, b) => a && b && !/\s$/.test(a.text) && !/^\s/.test(b.text);
  fit.lines.forEach((line, i) => {
    // 조각마다 앞에 더 띄울 간격
    const extra = line.map((p, k) => {
      const prev = line[k - 1];
      let e = 0;
      if (p.mark && prev && !prev.mark && attached(prev, p)) e += tight; // 형광펜 앞에 글자가 붙음
      if (!p.mark && prev?.mark && attached(prev, p)) e += tight;        // 형광펜 뒤에 글자가 붙음
      return e;
    });
    const total = line.reduce((sum, p, k) => sum + p.w + extra[k], 0);
    const startX = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
    const cy = top + lineH * i + lineH / 2;
    // 조각마다 글자를 쓰기 시작하는 x
    const xs = [];
    let acc = startX;
    line.forEach((p, k) => { acc += extra[k]; xs.push(acc); acc += p.w; });

    // 1) 형광펜 띠 (이어진 조각은 한 덩어리로)
    ctx.fillStyle = C.mark;
    let runStart = null;
    let runLeftPad = padX;
    let runText = '';
    const runs = [];       // 덩어리별 칠해진 영역 (릴스 애니메이션 중 글자색 바꿀 범위)
    const runOf = [];      // 조각 → 덩어리 번호
    line.forEach((p, k) => {
      const prev = line[k - 1];
      if (p.mark && runStart === null) {
        runStart = xs[k];
        runLeftPad = prev && !prev.mark && attached(prev, p) ? tight : padX;
      }
      if (p.mark) { runOf[k] = runs.length; runText += p.text; }
      const next = line[k + 1];
      if (p.mark && (!next || !next.mark)) {
        const end = xs[k] + p.w;
        const rightPad = next && attached(p, next) ? tight : padX;
        const full = end - runStart + runLeftPad + rightPad;
        const frac = markReveal === null ? 1
          : Math.min(1, Math.max(0, typeof markReveal === 'function' ? markReveal(markCount) : markReveal - markCount));
        markCount += 1;
        markTexts.push(runText);
        runText = '';
        runs.push({ x: runStart - runLeftPad, w: full * frac });
        if (frac > 0) ctx.fillRect(runStart - runLeftPad, cy - barH / 2, full * frac, barH);
        runStart = null;
      }
    });

    // 2) 글자
    let cx;
    line.forEach((p, k) => {
      cx = xs[k];
      setFont(ctx, style.font, p.bold ? style.boldWeight : style.weight, style.size, style.tracking, p.italic);
      if (p.mark && markReveal !== null) {
        // 칠하는 중: 원래 색으로 쓰고, 칠해진 부분만 형광펜 글자색으로 덮어씀
        const run = runs[runOf[k]];
        ctx.fillStyle = baseColor;
        ctx.fillText(p.text, cx, cy);
        if (run.w > 0) {
          ctx.save();
          ctx.shadowColor = 'transparent';
          ctx.beginPath();
          ctx.rect(run.x, cy - barH / 2, run.w, barH);
          ctx.clip();
          ctx.fillStyle = markText;
          ctx.fillText(p.text, cx, cy);
          ctx.restore();
        }
      } else if (p.mark) {
        // 형광펜 위 글자는 그림자를 넣지 않음 (그림자는 형광펜 띠에만 걸리게)
        ctx.save();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = markText;
        ctx.fillText(p.text, cx, cy);
        ctx.restore();
      } else {
        ctx.fillStyle = baseColor;
        ctx.fillText(p.text, cx, cy);
      }
    });
  });
  ctx.fillStyle = baseColor;
}

// ── 대비 ──────────────────────────────────────

function luminance(hex) {
  const c = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4]
    .map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** 두 색의 대비 비율 (1 = 같음, 21 = 검정·흰색) */
export function contrastRatio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** 배경색 위에서 더 잘 읽히는 글자색 (검정 또는 흰색, WCAG 대비 기준) */
export function contrastText(bgHex, dark = '#1D1D1F', light = '#FFFFFF') {
  if (!/^#[0-9a-f]{6}$/i.test(bgHex ?? '')) return dark;
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const bg = luminance(bgHex);
  return ratio(bg, luminance(dark)) >= ratio(bg, luminance(light)) ? dark : light;
}

// ── 이미지 ─────────────────────────────────────

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 3;

/**
 * 영역 안에 이미지를 그립니다.
 * focus {x, y, zoom}
 *   x, y : 0~1. 남거나 모자라는 방향에서 이미지를 어디에 둘지 (0.5 = 가운데)
 *   zoom : 1 = 영역을 꽉 채우는 크기. 1보다 크면 확대, 작으면 축소
 * 축소해서 빈 곳이 생기면 같은 사진을 크게 흐려서 깔아 테두리 색을 자연스럽게 이어줍니다.
 * track: true 면 그려진 영역을 기록 (끌어서 위치 맞추기·확대용)
 */
function drawImageCover(ctx, img, x, y, w, h, focus = null, track = false) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, focus?.zoom ?? 1));
  const scale = Math.max(w / iw, h / ih) * zoom;
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = x + (w - dw) * clamp01(focus?.x ?? 0.5);
  const dy = y + (h - dh) * clamp01(focus?.y ?? 0.5);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (dw < w - 0.5 || dh < h - 0.5) drawBlurFill(ctx, img, x, y, w, h, Math.max(w, h) * 0.035);
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();

  if (track) {
    // overflow: 영역보다 크거나(+) 작은(-) 만큼의 캔버스 픽셀. 이 범위에서 움직일 수 있음
    // scale: 원본 1픽셀이 캔버스 몇 픽셀로 늘어났는지 (화질 경고용)
    imageFrame = { x, y, w, h, overflowX: dw - w, overflowY: dh - h, scale, zoom };
  }
}

/** 같은 사진을 영역보다 크게 키워 흐리게 깔기 (축소했을 때 빈 테두리 채우기) */
function drawBlurFill(ctx, img, x, y, w, h, blur) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const scale = Math.max(w / iw, h / ih);
  const bleed = blur * 3;
  const dw = iw * scale + bleed * 2;
  const dh = ih * scale + bleed * 2;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;
  ctx.save();
  if ('filter' in ctx) {
    ctx.filter = `blur(${blur}px)`;
    ctx.drawImage(img, dx, dy, dw, dh);
  } else {
    const factor = Math.max(2, blur / 2);
    const tmp = document.createElement('canvas');
    tmp.width = Math.max(1, Math.round(dw / factor));
    tmp.height = Math.max(1, Math.round(dh / factor));
    const t = tmp.getContext('2d');
    t.imageSmoothingQuality = 'high';
    t.drawImage(img, 0, 0, tmp.width, tmp.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tmp, dx, dy, dw, dh);
  }
  ctx.restore();
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * 이미지를 꽉 채워 그리면서 가우시안 블러를 적용합니다.
 * 가장자리가 흐려지며 비지 않도록 블러 반경만큼 크게 그립니다.
 * ctx.filter 를 지원하지 않는 브라우저는 축소 후 확대하는 방식으로 비슷하게 흐립니다.
 */
function drawBlurredCover(ctx, img, W, H, blur, focus) {
  const bleed = blur * 3;
  if ('filter' in ctx) {
    ctx.save();
    ctx.filter = `blur(${blur}px)`;
    drawImageCover(ctx, img, -bleed, -bleed, W + bleed * 2, H + bleed * 2, focus, true);
    ctx.restore();
    imageFrame = { ...imageFrame, x: 0, y: 0, w: W, h: H };
    return;
  }
  const factor = Math.max(2, blur / 2);
  const tmp = document.createElement('canvas');
  tmp.width = Math.max(1, Math.round(W / factor));
  tmp.height = Math.max(1, Math.round(H / factor));
  const t = tmp.getContext('2d');
  t.imageSmoothingQuality = 'high';
  drawImageCover(t, img, 0, 0, tmp.width, tmp.height, focus, true);
  imageFrame = {
    x: 0, y: 0, w: W, h: H,
    overflowX: imageFrame.overflowX * (W / tmp.width), overflowY: imageFrame.overflowY * (H / tmp.height),
  };
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(tmp, 0, 0, W, H);
  ctx.restore();
}

function drawPlaceholder(ctx, x, y, w, h, s, font, withLabel = true) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#D9CFC2');
  g.addColorStop(1, '#A89B8C');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  if (!withLabel) return;
  setFont(ctx, font, font.weights.body, 28 * s, 0);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText(PLACEHOLDERS.image, x + w / 2, y + Math.min(h / 2, h * 0.3));
}

const pad = (n) => String(n).padStart(2, '0');
