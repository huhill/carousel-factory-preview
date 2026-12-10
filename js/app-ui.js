// 알림 · 변경 처리 (저장 + 다시 그리기)

import { $, saveDraft } from './app-state.js?v=20261210112943';
import { scheduleRender } from './app-cards.js?v=20261210112943';

// ── 알림 ───────────────────────────────────────

export function notify(text, type = 'info') {
  const el = $('notice');
  el.textContent = text;
  el.className = `notice ${type === 'error' ? 'error' : ''}`;
  el.hidden = false;
}
export const hideNotice = () => { $('notice').hidden = true; };

export function changed() {
  saveDraft();
  scheduleRender();
}
