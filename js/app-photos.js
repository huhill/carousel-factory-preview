// '사진 찾기' 창 · Ctrl+V 로 사진 붙여넣기

import { $, canHoldImage, CREDIT_LAYOUTS, saveDraft, slides, state } from './app-state.js?v=20261224163159';
import { plainText } from './render.js?v=20261224163159';
import { changed, notify } from './app-ui.js?v=20261224163159';
import { setUploadedImage } from './app-media.js?v=20261224163159';
import { updateActions } from './app-generate.js?v=20261224163159';
import { toggleSettings } from './app-settings.js?v=20261224163159';
import { addSpend, formatKrw } from './pricing.js?v=20261224163159';
import { fetchPhoto, SEARCH_ESTIMATE, searchFree, searchWeb } from './photo-search.js?v=20261224163159';

let slotId = null;      // 창이 열려 있는 장
let picked = null;      // 막혀서 복사해 넣어야 하는 사진
let turn = 0;           // 늦게 온 응답이 다른 장에 들어가지 않게
const memory = new Map(); // `${장}|${방식}` → 마지막 결과 (다시 열 때 비용 없이)

const slideOf = (id) => slides().find((s) => s.slot.id === id);
const mode = () => ($('photoFree').checked ? 'free' : 'web');
const error = (text) => { $('photoError').textContent = text; $('photoError').hidden = !text; };

/** 검색에 쓰는 그 장의 내용. 어떤 세트인지 알게 제목도 같이 */
function contextOf(slide) {
  const title = plainText(state.title).replace(/\s+/g, ' ').trim();
  if (slide.kind === 'cover') return title;
  const own = [slide.item?.name, plainText(slide.text ?? ''), slide.item?.meta].filter((t) => t?.trim()).join('\n');
  return own.trim() ? [title && `(카드뉴스 제목: ${title})`, own].filter(Boolean).join('\n') : title;
}

export function openPhotos(slot) {
  const slide = slideOf(slot.id);
  if (!slide) return;
  slotId = slot.id;
  turn += 1;
  $('photoTitle').textContent = slide.kind === 'cover' ? '사진 찾기 · 썸네일' : `사진 찾기 · #${slide.index}`;
  $('photoQuery').value = '';
  showLast();
  $('photoDialog').showModal();
}

function showLast() {
  picked = null;
  error('');
  setBusy(false);
  $('photoCopy').hidden = true;
  $('photoNote').textContent = mode() === 'free'
    ? '상업적 이용과 수정이 허용된 사진만 찾아요. 광고로 돌릴 카드에 알맞아요. 영화 장면이나 책 표지는 거의 없고, 하루 10번쯤까지만 찾을 수 있어요.'
    : '영화 장면, 책 표지, 인물까지 찾아요. 출처를 적어도 사용 허락을 받은 것은 아니에요. 광고로 돌릴 카드는 무료 사진을 권해요.';
  const last = memory.get(`${slotId}|${mode()}`);
  if (last) { $('photoQuery').value = last.query; drawResults(last.items); } else { $('photoGrid').replaceChildren(); $('photoGrid').hidden = true; }
}

function setBusy(on) {
  $('photoRun').disabled = on;
  $('photoRun').textContent = on ? '찾는 중…' : `찾기 (${SEARCH_ESTIMATE[mode()]})`;
}

async function run() {
  const slide = slideOf(slotId);
  if (!slide) return;
  const query = $('photoQuery').value.trim();
  const context = contextOf(slide);
  if (!query && !context) return error('카드 글을 먼저 쓰거나 검색어를 적어 주세요.');
  const how = mode();
  if (!state.apiKey && (how === 'web' || !query || /[^\x20-\x7e]/.test(query))) {
    $('photoDialog').close();
    toggleSettings(true);
    $('apiKey').focus();
    return notify('OpenAI API 키를 먼저 입력하세요.', 'error');
  }
  const mine = ++turn;
  const id = slotId;
  error('');
  setBusy(true);
  $('photoCopy').hidden = true;
  picked = null;
  try {
    const found = await (how === 'free' ? searchFree : searchWeb)({ apiKey: state.apiKey, query, context });
    if (found.usd) { addSpend(found.usd); updateActions(); }
    if (found.items.length) memory.set(`${id}|${how}`, found);
    if (mine !== turn) return;
    $('photoQuery').value = found.query ?? query;
    drawResults(found.items);
    if (!found.items.length) error('맞는 사진을 찾지 못했어요. 검색어를 더 짧거나 흔한 말로 바꿔 보세요.');
    else if (found.usd) $('photoNote').textContent = `이번 검색 ${formatKrw(found.usd)}. 마음에 드는 사진을 누르세요. 검색어를 고쳐 다시 찾을 수도 있어요.`;
  } catch (e) {
    if (e?.usd) { addSpend(e.usd); updateActions(); }
    if (mine === turn) error(e?.message || String(e));
  } finally {
    if (mine === turn) setBusy(false);
  }
}

function drawResults(items) {
  const grid = $('photoGrid');
  grid.hidden = !items.length;
  grid.replaceChildren(...items.map((it) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'photo-item';
    b.title = [it.title, it.share ? '이 사진을 쓴 결과물도 같은 조건(CC BY-SA)으로 공개해야 해요' : ''].filter(Boolean).join('\n');
    const img = document.createElement('img');
    img.referrerPolicy = 'no-referrer';
    img.loading = 'lazy';
    img.alt = it.title || '검색한 사진';
    img.addEventListener('error', () => { b.hidden = true; });
    img.src = it.thumb;
    const info = document.createElement('span');
    info.textContent = [it.badge, it.w && it.h ? `${it.w}×${it.h}` : ''].filter(Boolean).join(' · ');
    b.append(img, info);
    b.addEventListener('click', () => pick(it, b));
    return b;
  }));
}

async function pick(item, button) {
  const mine = ++turn;
  const id = slotId;
  error('');
  setBusy(false);
  $('photoCopy').hidden = true;
  picked = null;
  for (const b of $('photoGrid').children) b.classList.toggle('loading', b === button);
  const file = await fetchPhoto(item.url);
  button.classList.remove('loading');
  if (mine !== turn) return;
  if (file) { await place(id, file, item.credit); return; }
  // 그 사이트가 막은 사진: 큰 그림을 보여주고 복사해서 붙여넣게
  picked = item;
  $('photoBig').src = item.thumb;
  $('photoBig').alt = item.title || '고른 사진';
  $('photoLink').href = item.page || item.url;
  $('photoCopy').hidden = false;
  $('photoCopy').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/** 사진을 넣고, 출처를 적을 수 있는 형식이면 출처도 */
async function place(id, file, credit) {
  const slide = slideOf(id);
  if (!slide || !canHoldImage(slide)) return;
  const { slot } = slide;
  if (slot.status === 'loading') return notify('그림을 만드는 중이라 넣지 못했어요. 끝난 뒤에 다시 넣어 주세요.', 'error');
  if (!await setUploadedImage(slot, file)) { $('photoDialog').close(); return; }
  if (credit && (slide.kind === 'cover' || CREDIT_LAYOUTS.includes(slide.layout))) {
    slot.credit = credit;
    slot.creditMark = false; // 사이트 이름은 저작권자가 아니므로 ⓒ 없이
  }
  if ($('photoDialog').open) $('photoDialog').close();
  changed();
}

// ── 붙여넣기 ───────────────────────────────────

let lastCard = null; // 마지막으로 누른 카드
document.addEventListener('pointerdown', (e) => { lastCard = e.target.closest?.('.slide-card')?.dataset.id ?? null; }, true);

function onPaste(e) {
  const data = e.clipboardData;
  const file = [...(data?.files ?? [])].find((f) => f.type.startsWith('image/'));
  if (!file) return;
  const inPhotos = $('photoDialog').open;
  // 다른 창이 열려 있거나, 글 칸에 글을 붙여넣는 중이면 그대로 둠
  if (!inPhotos && document.querySelector('dialog[open]')) return;
  if (!inPhotos && e.target.closest?.('input, textarea') && data.types.includes('text/plain')) return;
  e.preventDefault();
  if (inPhotos) { turn += 1; place(slotId, file, picked?.credit ?? ''); return; }
  const id = lastCard ?? document.querySelector('.slide-card:hover')?.dataset.id;
  const slide = id && slideOf(id);
  if (!slide) return notify('사진을 넣을 카드를 한 번 누른 뒤 Ctrl+V 를 눌러 주세요.');
  if (!canHoldImage(slide)) return notify('이 형식의 카드에는 사진을 넣을 수 없어요.', 'error');
  place(id, file, '');
}

export function initPhotos() {
  $('photoClose').addEventListener('click', () => $('photoDialog').close());
  $('photoDialog').addEventListener('close', () => {
    if ($('photoDialog').open) return; // 닫자마자 다시 열면 이 알림이 늦게 옴
    turn += 1; slotId = null; picked = null; $('photoBig').removeAttribute('src');
  });
  $('photoForm').addEventListener('submit', (e) => { e.preventDefault(); if (!$('photoRun').disabled) run(); });
  $('photoFree').checked = state.settings.photoFree === true;
  for (const id of ['photoWeb', 'photoFree']) {
    $(id).addEventListener('change', () => { state.settings.photoFree = $('photoFree').checked; saveDraft(); turn += 1; $('photoQuery').value = ''; showLast(); });
  }
  document.addEventListener('paste', onPaste);
}
