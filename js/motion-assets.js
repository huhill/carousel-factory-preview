// 모션그래픽 릴스 2단계: 소품 시트(초록 배경에 4개씩) 그리기 → 조각으로 나누기, 빈 배경 그리기

import { removeFlat, removeGreen } from './cutout.js?v=20261223101506';
import { loadImage } from './render.js?v=20261223101506';

const COLS = 2;
const ROWS = 2;
export const SHEET_CELLS = COLS * ROWS;

const LOOK = 'Handmade paper collage look: vintage black and white photo cut-outs combined with pieces of plain boldly colored paper, visible paper grain, '
  + 'crisp scissor edges, simple strong silhouettes that read instantly on a phone';
const NO_TEXT = 'Absolutely no letters, numbers, logos, stamps, newspaper print or watermarks anywhere.';
const CELL_NAMES = ['top left', 'top right', 'bottom left', 'bottom right'];

const colorLine = (palette) => (palette?.length ? ` Colored paper uses only these colors plus black, white and gray: ${palette.join(', ')}.` : '');

/** 소품 4개를 2×2 칸에 하나씩 */
export function sheetPrompt(props, { palette = [], withReference = false } = {}) {
  return [
    `A prop sheet of ${props.length} separate cut-out pieces for a stop-motion animation, arranged in 2 columns and 2 rows, one piece centered in each quarter of the image.`,
    ...props.map((p, i) => `${CELL_NAMES[i]}: ${p.drawing}.`),
    'The entire background is one perfectly flat, uniform, pure chroma key green (#00FF00), with no texture, gradient, shadow, floor or grid lines.',
    'Each piece is complete from top to bottom and never cropped, forms one single connected shape, and fills about three quarters of its own quarter.',
    'Leave a wide empty green gap around every piece. Pieces never touch or overlap each other or the image edge. Do not draw any extra small scraps.',
    'No green inside the pieces. Cut tightly along the silhouette, without any white border, outline or drop shadow.',
    `${LOOK}.${colorLine(palette)}`,
    withReference ? 'The attached image is only a reference for colors and for how the people look and dress. Do not copy its composition, background or layout. Its background color must not appear: the background stays chroma key green.' : '',
    NO_TEXT,
  ].filter(Boolean).join('\n');
}

export function backdropPrompt(place, { palette = [] } = {}) {
  return [
    `An empty vertical backdrop for a paper collage stop-motion animation: ${place}.`,
    'Built only from a few large layers of torn and cut plain colored paper with soft shadows between the layers, so it feels like a miniature paper theater set.',
    'A clear flat ground runs along the bottom fifth. The middle is open space where characters will be placed later, and the upper third is calm and almost empty.',
    'No people, no animals and no main objects. Low detail, medium contrast, so that cut-outs placed on top stand out.',
    `Same world as this look: ${LOOK}.${colorLine(palette)}`,
    NO_TEXT,
  ].join('\n');
}

function canvasOf(w, h, read = false) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d', { willReadFrequently: read })];
}

const MASK_W = 320;   // 덩어리 찾기는 작은 그림으로 (빠르고, 실금 하나로 떨어진 조각도 붙음)
const ALPHA_ON = 60;

/** 붙어 있는 덩어리 찾기: [{ size, cx, cy, x0, y0, x1, y1, id }], 픽셀마다 덩어리 번호 */
function blobs(alpha, w, h) {
  const label = new Int32Array(w * h);
  const list = [];
  const stack = [];
  for (let start = 0; start < w * h; start++) {
    if (label[start] || alpha[start * 4 + 3] < ALPHA_ON) continue;
    const id = list.length + 1;
    const b = { id, size: 0, cx: 0, cy: 0, x0: w, y0: h, x1: 0, y1: 0 };
    stack.push(start);
    label[start] = id;
    while (stack.length) {
      const p = stack.pop();
      const x = p % w;
      const y = (p - x) / w;
      b.size += 1; b.cx += x; b.cy += y;
      b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x);
      b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (!label[q] && alpha[q * 4 + 3] >= ALPHA_ON) { label[q] = id; stack.push(q); }
        }
      }
    }
    b.cx /= b.size;
    b.cy /= b.size;
    list.push(b);
  }
  return { list, label };
}

/**
 * 소품 시트 → 조각 4개 (칸 순서). 못 찾은 칸은 null
 * @returns {Promise<{pieces:(object|null)[], problem:string}>}
 */
export async function splitSheet(img, count = SHEET_CELLS) {
  // 참고 그림 때문에 배경이 초록이 아니라 다른 한 색으로 나올 때도 있어, 그 색을 빼고 오림
  const src = removeGreen(img) || removeFlat(img);
  if (!src) return { pieces: Array(count).fill(null), problem: '배경이 한 색이 아니라 조각을 나누지 못했어요' };
  const cut = await loadImage(src);
  const W = cut.naturalWidth;
  const H = cut.naturalHeight;
  const k = MASK_W / W;
  const [small, sg] = canvasOf(MASK_W, H * k, true);
  sg.drawImage(cut, 0, 0, small.width, small.height);
  const w = small.width;
  const h = small.height;
  const { list, label } = blobs(sg.getImageData(0, 0, w, h).data, w, h);
  const cells = Array.from({ length: count }, () => []);
  let merged = false;
  for (const b of list) {
    if (b.size < w * h * 0.0006) continue; // 먼지
    const col = Math.min(COLS - 1, Math.floor((b.cx / w) * COLS));
    const row = Math.min(ROWS - 1, Math.floor((b.cy / h) * ROWS));
    // 두 칸의 가운데를 모두 덮는 덩어리 = 조각끼리 붙어서 나온 것
    const covers = (a0, a1, n, len) => Array.from({ length: n }, (_, i) => ((i + 0.5) * len) / n).filter((c) => a0 <= c && c <= a1).length;
    if (covers(b.x0, b.x1, COLS, w) > 1 || covers(b.y0, b.y1, ROWS, h) > 1) merged = true;
    cells[row * COLS + col]?.push(b);
  }
  const pieces = cells.map((found) => {
    if (!found.length) return null;
    const main = Math.max(...found.map((b) => b.size));
    const keep = found.filter((b) => b.size >= main * 0.02);
    return makePiece(cut, keep, label, w, h, k);
  });
  const missing = pieces.filter((p) => !p).length;
  return { pieces, problem: merged ? '조각끼리 붙어서 나왔어요' : missing ? `조각 ${missing}개가 빠졌어요` : '' };
}

const RIM = 7;     // 흰 가위 테두리(px)
const PAD = 40;    // 그림자가 잘리지 않게

/** 덩어리만 오려서 흰 테두리와 그림자를 미리 만들어 둠 (프레임마다 계산하지 않게) */
function makePiece(cut, keep, label, w, h, k) {
  const ids = new Set(keep.map((b) => b.id));
  const x0 = Math.max(0, Math.min(...keep.map((b) => b.x0)) - 2);
  const y0 = Math.max(0, Math.min(...keep.map((b) => b.y0)) - 2);
  const x1 = Math.min(w, Math.max(...keep.map((b) => b.x1)) + 3);
  const y1 = Math.min(h, Math.max(...keep.map((b) => b.y1)) + 3);
  const mw = x1 - x0;
  const mh = y1 - y0;
  // 다른 조각이 네모 안에 걸리면 지움: 이 조각 덩어리 + 둘레 2칸만 남기는 마스크
  const [mask, mg] = canvasOf(mw, mh);
  const md = mg.createImageData(mw, mh);
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      let on = false;
      for (let dy = -2; dy <= 2 && !on; dy++) {
        for (let dx = -2; dx <= 2 && !on; dx++) {
          const X = x + x0 + dx;
          const Y = y + y0 + dy;
          on = X >= 0 && Y >= 0 && X < w && Y < h && ids.has(label[Y * w + X]);
        }
      }
      if (on) md.data[(y * mw + x) * 4 + 3] = 255;
    }
  }
  mg.putImageData(md, 0, 0);
  const pw = Math.round(mw / k);
  const ph = Math.round(mh / k);
  const [body, bg] = canvasOf(pw, ph);
  bg.drawImage(mask, 0, 0, pw, ph);
  bg.globalCompositeOperation = 'source-in';
  bg.drawImage(cut, x0 / k, y0 / k, mw / k, mh / k, 0, 0, pw, ph);

  const tinted = (color) => {
    const [c, g] = canvasOf(pw, ph);
    g.drawImage(body, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, pw, ph);
    return c;
  };
  const [image, g] = canvasOf(pw + PAD * 2, ph + PAD * 2);
  const white = tinted('#FBF8F1');
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    g.drawImage(white, PAD + Math.cos(a) * RIM, PAD + Math.sin(a) * RIM);
  }
  g.drawImage(body, PAD, PAD);
  const [shadow, s] = canvasOf(image.width, image.height);
  s.filter = 'blur(9px)';
  s.globalAlpha = 0.42;
  s.drawImage(tinted('#000'), PAD, PAD);
  return { image, shadow, w: pw, h: ph, pad: PAD };
}
