// 타이포그래피 썸네일: 카드 아래 글자 설정 줄 + 제목 글자 그리기 (그림은 app-generate 가 따로 만듦)

import { addSpend, costFromUsage, estimateCost, formatKrw, recordUsage } from './pricing.js?v=20261224163610';
import { getProvider } from './providers/index.js?v=20261224163610';
import { contrastRatio, loadImage, plainText } from './render.js?v=20261224163610';
import {
  bare, cutLettering, dropRetired, LETTER_QUALITY, LETTER_TEXT_USD, letteringIssue, letteringPrompt, normalizeTypo, pickedStyle, planLettering, readLettering, TYPO_STYLES, typoColor, typoShade,
} from './lettering.js?v=20261224163610';
import { $, currentModel, hasContent, slides, state, storyText } from './app-state.js?v=20261224163610';
import { changed, hideNotice, notify } from './app-ui.js?v=20261224163610';
import { toggleSettings } from './app-settings.js?v=20261224163610';
import { updateLetters } from './app-letters.js?v=20261224163610';
import { scheduleRender } from './app-cards.js?v=20261224163610';

const isTypo = (slide) => slide?.kind === 'cover' && slide.layout === 'typo';
const coverTitle = () => plainText(state.title).trim();

/** 글자를 새로 그려야 하는지: 아직 없거나, 제목이 바뀜 */
export const needsLettering = (slide) => isTypo(slide)
  && (!state.cover.lettering || bare(state.cover.typo.title) !== bare(coverTitle()));

/** 글자 한 번 그리는 값 (아이디어·검사 포함, USD). 모르면 null */
export function letteringCost(typo = state.cover.typo, model = currentModel()) {
  const one = estimateCost(model, LETTER_QUALITY, getProvider('openai').sizeFor(pickedStyle(typo).shape));
  return one ? { usd: one.usd + LETTER_TEXT_USD, measured: one.measured } : null;
}

/** 스타일·줄 나눔·장난 정하기. 실패하면 letterError 를 남기고 false */
export async function planCover() {
  const slot = state.cover;
  slot.letterStatus = 'loading';
  slot.letterError = '';
  scheduleRender();
  const { style, picked } = dropRetired(slot.typo); // 뺀 스타일(손글씨)로 그린 카드는 새로 고름
  // 그림이 이미 있으면 'AI가 고름'이어도 그 그림에 맞춘 스타일을 유지
  const fixed = style === 'auto' && slot.image && picked ? picked : style;
  try {
    const plan = await planLettering({
      apiKey: state.apiKey, title: coverTitle(), story: state.bodies.map((b) => plainText(storyText(b))).join(' / '), typo: { ...slot.typo, style: fixed, picked },
    });
    // 기다리는 동안 바꾼 자리·크기·배경·칠은 지킴
    const { dx, dy, size, dark, shade, paint, split } = slot.typo;
    slot.typo = normalizeTypo({ ...plan, style, dx, dy, size, dark, shade, paint, split });
    return true;
  } catch (e) {
    slot.letterStatus = 'error';
    slot.letterError = e?.message || String(e);
    return false;
  }
}

/** 정해진 대로 글자를 그려 배경을 지우고, 제대로 그려졌는지 읽어봄 (planCover 다음에) */
export async function drawLettering(provider) {
  const slot = state.cover;
  const title = coverTitle();
  const { typo } = slot;
  const model = currentModel();
  try {
    const { prompt, shape } = letteringPrompt(typo, title);
    const { src, usage } = await provider.generate({ prompt, shape, quality: LETTER_QUALITY, model, apiKey: state.apiKey });
    const usd = usage ? costFromUsage(model, usage) : null;
    if (usd != null) {
      addSpend(usd);
      recordUsage(model, LETTER_QUALITY, provider.sizeFor?.(shape) ?? shape, usd);
    }
    const cut = cutLettering(await loadImage(src));
    if (!cut) throw new Error('글자 배경을 깨끗하게 지우지 못했어요. 글자를 다시 뽑아주세요.');
    slot.lettering = await loadImage(cut);
    slot.letterUsd = usd;
    slot.typo = { ...slot.typo, paint: [], split: null, title, read: '', made: madeKey(typo) };
    scheduleRender();
    const read = await readLettering(slot.lettering, state.apiKey);
    slot.typo = { ...slot.typo, read };
    slot.letterStatus = 'done';
  } catch (e) {
    slot.letterStatus = 'error';
    slot.letterError = e?.message || String(e);
  }
  changed();
}
const madeKey = (typo) => `${pickedStyle(typo).id}|${typoColor(typo)}`;

async function redraw() {
  const cover = slides()[0];
  if (!hasContent(cover)) return notify('먼저 썸네일 제목을 입력하세요.', 'error');
  if (!state.apiKey) {
    toggleSettings(true);
    $('apiKey').focus();
    return notify('OpenAI API 키를 먼저 입력하세요.', 'error');
  }
  if (state.busy || state.cover.letterStatus === 'loading') return;
  hideNotice();
  let provider;
  try { provider = getProvider(state.settings.provider); } catch (e) { return notify(e.message, 'error'); }
  state.busy = true;
  try {
    if (await planCover()) await drawLettering(provider);
  } finally {
    state.busy = false;
  }
  if (state.cover.letterStatus === 'error') notify(`글자를 그리지 못했어요: ${state.cover.letterError}`, 'error');
  changed();
}

/** 카드 아래 글자 설정 줄 만들기 (썸네일 카드만) */
export function initTypoRow(card) {
  const row = card.root.querySelector('.typo-row');
  row.innerHTML = `
    <div class="typo-line">
      <label>글자 <select class="typo-style" aria-label="글자 스타일"></select></label>
      <input type="color" class="typo-color" aria-label="글자 색" title="글자 색 · 다시 뽑을 때 적용">
      <button type="button" class="ghost icon" data-act="letter"></button>
    </div>
    <textarea class="typo-idea" rows="2" maxlength="400" spellcheck="false" aria-label="글자에 넣을 장난" placeholder="글자에 넣을 장난 · 비워두면 AI가 정해요"></textarea>
    <div class="typo-line typo-paint">
      <button type="button" class="ghost icon" data-act="paint" aria-pressed="false">조각 칠하기</button>
      <input type="color" class="typo-paint-color" value="#ffd400" aria-label="칠할 색" title="칠할 색">
      <button type="button" class="ghost icon" data-act="unpaint">칠 지우기</button>
    </div>
    <div class="typo-line typo-arrange">
      <button type="button" class="ghost icon" data-act="arrange" aria-pressed="false">글자 배치</button>
      <select class="typo-unit" aria-label="함께 움직일 단위" title="함께 움직일 단위"><option value="word">낱말</option><option value="char">글자</option><option value="line">줄</option></select>
      <button type="button" class="ghost icon" data-act="fix" aria-pressed="false" title="자동으로 나눈 글자가 틀렸을 때">묶음 고치기</button>
      <button type="button" class="ghost icon" data-act="home">처음 배치로</button>
    </div>
    <label class="typo-size"><span>글자 크기</span><input type="range" min="40" max="180" step="2" aria-label="글자 크기"><output></output></label>
    <div class="typo-size typo-shade"><label class="check"><input type="checkbox"> 배경 어둡게</label><input type="range" min="0" max="100" step="5" aria-label="배경 어둡게 진하기" title="진하기 · 100%면 검은 단색"><output></output></div>
    <small></small>`;
  const q = (s) => row.querySelector(s);
  const ui = { row, style: q('.typo-style'), color: q('.typo-color'), draw: q('[data-act="letter"]'), idea: q('.typo-idea'), sizeRow: q('.typo-size'), size: q('.typo-size input'), sizeOut: q('output'), note: q('small'),
    paintRow: q('.typo-paint'), paint: q('[data-act="paint"]'), paintColor: q('.typo-paint-color'), unpaint: q('[data-act="unpaint"]'),
    arrangeRow: q('.typo-arrange'), arrange: q('[data-act="arrange"]'), unit: q('.typo-unit'), fix: q('[data-act="fix"]'), home: q('[data-act="home"]'),
    dark: q('.typo-shade [type="checkbox"]'), shade: q('.typo-shade [type="range"]'), shadeOut: q('.typo-shade output') };
  ui.style.innerHTML = `<option value="auto">AI가 고름</option>${TYPO_STYLES.map((t) => `<option value="${t.id}"${t.retired ? ' hidden disabled' : ''}>${t.label}</option>`).join('')}`;
  const set = (patch) => { state.cover.typo = { ...state.cover.typo, ...patch }; changed(); };
  ui.style.addEventListener('change', () => set({ style: ui.style.value, color: '' }));
  ui.color.addEventListener('input', () => set({ color: ui.color.value }));
  ui.idea.addEventListener('input', () => set({ idea: ui.idea.value, ideaBy: ui.idea.value.trim() ? 'user' : 'ai' }));
  ui.size.addEventListener('input', () => set({ size: Number(ui.size.value) / 100 }));
  ui.dark.addEventListener('change', () => set({ dark: ui.dark.checked }));
  ui.shade.addEventListener('input', () => set({ shade: Number(ui.shade.value) / 100 }));
  ui.paint.addEventListener('click', () => { card.painting = !card.painting; card.letters = null; scheduleRender(); });
  ui.unpaint.addEventListener('click', () => set({ paint: [] }));
  ui.draw.addEventListener('click', redraw);
  card.typo = ui;
}

/** @returns {string} 카드에 띄울 경고 (없으면 '') */
export function updateTypoRow(card, slide) {
  const ui = card.typo;
  if (!ui) return '';
  ui.row.hidden = !isTypo(slide);
  // 글자가 없거나 새로 그리는 중이면 칠하기를 끔
  if (ui.row.hidden || !state.cover.lettering || state.cover.letterStatus === 'loading') card.painting = false;
  if (ui.row.hidden) card.letters = null;
  card.root.classList.toggle('painting', Boolean(card.painting));
  if (ui.row.hidden) return '';
  const { typo, lettering, letterStatus, letterError, letterUsd } = state.cover;
  const loading = letterStatus === 'loading';
  const picked = typo.style === 'auto' && typo.picked ? ` (${pickedStyle(typo).label})` : '';
  ui.style.options[0].text = `AI가 고름${picked}`;
  if (document.activeElement !== ui.style) ui.style.value = typo.style;
  if (document.activeElement !== ui.color) ui.color.value = typoColor(typo);
  ui.color.hidden = typo.style === 'auto' && !typo.picked;
  if (document.activeElement !== ui.idea) ui.idea.value = typo.idea;
  ui.draw.textContent = lettering ? '글자 다시 뽑기' : '글자 그리기';
  ui.draw.disabled = loading || state.busy;
  ui.sizeRow.hidden = !lettering;
  if (document.activeElement !== ui.size) ui.size.value = Math.round(typo.size * 100);
  ui.sizeOut.textContent = `${Math.round(typo.size * 100)}%`;
  ui.paintRow.hidden = !lettering;
  ui.paint.setAttribute('aria-pressed', String(Boolean(card.painting)));
  ui.paint.textContent = card.painting ? '칠하기 끝내기' : '조각 칠하기';
  ui.paint.disabled = loading;
  ui.paintColor.hidden = !card.painting;
  ui.unpaint.hidden = !typo.paint.length;
  const arrangeNote = updateLetters(card, state.cover, loading);
  ui.dark.checked = typo.dark;
  ui.shade.hidden = ui.shadeOut.hidden = !typo.dark;
  if (document.activeElement !== ui.shade) ui.shade.value = Math.round(typo.shade * 100);
  ui.shadeOut.textContent = `${Math.round(typo.shade * 100)}%`;
  const cost = letteringCost();
  ui.note.textContent = [
    card.painting ? '글자를 누르거나 문질러서 칠해요 · 같은 색으로 다시 누르면 원래 색' : arrangeNote || (lettering ? '글자는 끌어서 옮길 수 있어요' : '제목 글자를 AI가 그려요'),
    letterUsd != null ? `마지막 글자 ${formatKrw(letterUsd)}` : cost ? `한 번에 약 ${formatKrw(cost.usd)}` : '',
  ].filter(Boolean).join(' · ');
  if (loading) return '';
  if (letterStatus === 'error') return `글자 그리기 실패: ${letterError}`;
  if (!lettering) return '';
  return letteringIssue(typo, coverTitle())
    || (typo.made && typo.made !== madeKey(typo) ? '글자 스타일이나 색은 글자를 다시 뽑아야 바뀌어요.' : '')
    || (typoShade(typo) >= 0.5 && !typo.paint.length && contrastRatio(typoColor(typo), '#000000') < 3 ? '글자색이 어두워 검은 배경에 묻힐 수 있어요. 조각 칠하기로 밝은 색을 칠해보세요.' : '');
}
