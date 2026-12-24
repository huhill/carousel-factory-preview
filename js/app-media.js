// 직접 넣는 사진: 파일 선택 · 끌어다 놓기

import { loadImage } from './render.js?v=20261224163159';
import { CENTER } from './app-state.js?v=20261224163159';
import { isAutoCredit } from './photo-search.js?v=20261224163159';
import { hideNotice, notify } from './app-ui.js?v=20261224163159';
import { scheduleRender } from './app-cards.js?v=20261224163159';

// ── 직접 넣은 사진 ─────────────────────────────

export const MAX_UPLOAD_SIDE = 2048; // 긴 변 기준. 이보다 크면 줄여서 메모리 사용을 줄임

export const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');

/** 사진 찾기가 넣은 출처는 그 사진의 것이므로 사진이 바뀌거나 빠지면 지움 */
export function dropAutoCredit(slot) {
  if (!isAutoCredit(slot.credit)) return;
  slot.credit = '';
  slot.creditMark = true;
}

/** @returns {Promise<boolean>} 넣었으면 true */
export async function setUploadedImage(slot, file) {
  if (/\.(heic|heif)$/i.test(file.name) || /heic|heif/i.test(file.type)) {
    notify('HEIC(아이폰 원본) 사진은 이 브라우저에서 열 수 없습니다. JPG나 PNG로 바꿔서 넣어주세요.', 'error');
    return false;
  }
  if (!file.type.startsWith('image/')) { notify('이미지 파일만 넣을 수 있습니다.', 'error'); return false; }
  const url = URL.createObjectURL(file);
  try {
    const original = await loadImage(url);
    const scale = Math.min(1, MAX_UPLOAD_SIDE / Math.max(original.naturalWidth, original.naturalHeight));
    let image = original;
    if (scale < 1) {
      const c = document.createElement('canvas');
      c.width = Math.round(original.naturalWidth * scale);
      c.height = Math.round(original.naturalHeight * scale);
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(original, 0, 0, c.width, c.height);
      const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
      image = await loadImage(c.toDataURL(type, 0.92));
    }
    // 사진은 저절로 톤 기준이 되지 않음 (체크해 둔 사진을 다른 사진으로 바꿀 때만 유지)
    if (slot.source !== 'upload') slot.isBase = false;
    slot.image = image;
    slot.source = 'upload';
    slot.focus = CENTER();
    slot.status = 'done';
    slot.error = '';
    slot.lastUsage = null;
    dropAutoCredit(slot);
    hideNotice();
    scheduleRender();
    return true;
  } catch {
    notify('사진을 열 수 없습니다. 다른 파일로 시도해주세요.', 'error');
    return false;
  } finally {
    // 줄이지 않은 경우 image 가 이 주소를 계속 쓰므로, 줄였을 때만 해제
    if (slot.image?.src !== url) URL.revokeObjectURL(url);
  }
}

// 카드 밖에 파일을 떨어뜨려도 브라우저가 파일을 열어버리지 않게
window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener('drop', (e) => { if (hasFiles(e)) e.preventDefault(); });
