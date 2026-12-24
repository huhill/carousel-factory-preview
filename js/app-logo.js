// CTA 로고: 사용자가 올린 이미지를 정사각형 가운데로 잘라 동그랗게 만들고 줄여서 이 브라우저에 저장
//  - 투명한 로고도 보이도록 원 안은 흰 바탕을 깔고 그 위에 로고를 그림

import { loadImage } from './render.js?v=20261224160152';
import { state, store } from './app-state.js?v=20261224160152';
import { changed, notify } from './app-ui.js?v=20261224160152';

const LOGO_KEY = 'cardnews.logo';
const LOGO_SIZE = 360; // 저장 크기(px). CTA 에는 1080 기준 110px 로 그려지므로 넉넉함

/** 저장해 둔 로고 불러오기 (없으면 로고 없이) */
export async function loadSavedLogo() {
  const data = store.get(LOGO_KEY);
  if (!data) return;
  try { state.logo = await loadImage(data); } catch { state.logo = null; }
}

/** 파일 → 동그란 PNG data URL */
async function makeRoundLogo(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (!side) throw new Error('empty');
    const c = document.createElement('canvas');
    c.width = LOGO_SIZE;
    c.height = LOGO_SIZE;
    const x = c.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.beginPath();
    x.arc(LOGO_SIZE / 2, LOGO_SIZE / 2, LOGO_SIZE / 2, 0, Math.PI * 2);
    x.clip();
    x.fillStyle = '#FFFFFF';
    x.fillRect(0, 0, LOGO_SIZE, LOGO_SIZE);
    x.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, LOGO_SIZE, LOGO_SIZE);
    return c.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function setLogo(file) {
  if (!file || !file.type.startsWith('image/')) {
    notify('이미지 파일만 넣을 수 있어요.', 'error');
    return;
  }
  try {
    const data = await makeRoundLogo(file);
    state.logo = await loadImage(data);
    store.set(LOGO_KEY, data);
    changed();
  } catch {
    notify('로고를 읽지 못했습니다. JPG·PNG 파일로 넣어주세요.', 'error');
  }
}

/** 저장된 로고 (동그란 PNG data URL, 없으면 null) */
export const savedLogo = () => store.get(LOGO_KEY) || null;

/** 세트 파일에서 가져온 로고 쓰기 */
export async function useLogoData(data) {
  if (typeof data !== 'string' || !data.startsWith('data:image/')) return;
  try {
    state.logo = await loadImage(data);
    store.set(LOGO_KEY, data);
    changed();
  } catch { /* 읽지 못하면 그대로 */ }
}

export function clearLogo() {
  state.logo = null;
  store.del(LOGO_KEY);
  changed();
}
