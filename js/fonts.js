// 폰트 로더: 선택된 폰트의 스타일시트를 필요할 때만 붙이고,
// 캔버스에 그릴 글자가 실제로 내려받아졌는지 확인합니다.
// (구글 폰트 등은 한글을 여러 조각으로 나눠 제공하므로, 쓰는 글자를 지정해서 미리 불러와야
//  캔버스에서 기본 폰트로 대체되지 않습니다.)

import { FONTS } from './config.js?v=20261210112943';

export function fontById(id) {
  return FONTS.find((f) => f.id === id) ?? FONTS[0];
}

export const fontStack = (font) => `"${font.family}", ${font.fallback ?? 'sans-serif'}`;

const sheets = new Map(); // css url → Promise

function ensureStylesheet(url) {
  if (!url) return Promise.resolve();
  if (!sheets.has(url)) {
    sheets.set(url, new Promise((resolve) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = url;
      link.onload = () => resolve();
      link.onerror = () => resolve(); // 실패해도 대체 폰트로 계속 진행
      document.head.appendChild(link);
    }));
  }
  return sheets.get(url);
}

const loadedChars = new Map(); // `${family}|${weight}` → Set(chars)

/**
 * 폰트의 지정 굵기로 text 안의 글자를 불러옵니다.
 * @returns {Promise<boolean>} 새로 불러온 글자가 있으면 true
 */
export async function loadGlyphs(font, weights, text) {
  await ensureStylesheet(font.css);
  const chars = [...new Set(text.replace(/\s/g, ''))];
  let loadedAny = false;
  await Promise.all([...new Set(weights)].map(async (weight) => {
    const key = `${font.family}|${weight}`;
    const done = loadedChars.get(key) ?? new Set();
    const missing = chars.filter((c) => !done.has(c));
    if (!missing.length) return;
    try {
      await document.fonts.load(`${weight} 40px "${font.family}"`, missing.join(''));
      loadedAny = true;
    } catch { /* 대체 폰트 사용 */ }
    missing.forEach((c) => done.add(c));
    loadedChars.set(key, done);
  }));
  return loadedAny;
}
