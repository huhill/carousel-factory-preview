// 되돌리기 / 다시 하기
//  - 작업 내용(글자, 장 구성·순서, 형식, 일정, 출처, 사진·AI 이미지와 위치, 스티커, 캡션)만 기록. 설정·API 키·로고는 제외
//  - 상태가 바뀌면 입력이 1초 멈추면 한 단계로 기록 → 타이핑·끌기는 묶여서 한 단계
//  - 이미지는 다시 만들지 않고 메모리에 있는 것을 그대로 다시 씀 (비용 없음). 새로고침하면 기록은 사라짐

import { $, makeSlot, normalizeItem, saveDraft, state, touchListeners } from './app-state.js?v=20261224154943';
import { scheduleRender } from './app-cards.js?v=20261224154943';
import { renderCaption } from './app-compose.js?v=20261224154943';
import { updateActions } from './app-generate.js?v=20261224154943';
import { notify } from './app-ui.js?v=20261224154943';

const LIMIT = 30;
const WAIT = 1000; // 입력이 이만큼 멈추면 한 단계로 기록

const undoStack = [];
const redoStack = [];
let current = null;     // 마지막으로 기록된 상태
let currentKey = '';
let timer = null;

// 이미지 객체 → 번호 (같은 이미지인지 비교용)
const imageIds = new WeakMap();
let nextImageId = 1;
const imageKey = (img) => {
  if (!img) return 0;
  if (!imageIds.has(img)) imageIds.set(img, nextImageId++);
  return imageIds.get(img);
};

const slotPart = (s) => ({
  image: s.image, source: s.source, check: s.check ?? [], isBase: Boolean(s.isBase), aiAt: s.aiAt ?? 0, focus: { ...s.focus }, stickers: (s.stickers ?? []).map((st) => ({ ...st })),
});

function snapshot() {
  return {
    title: state.title,
    cta: state.cta,
    ctaAccount: state.ctaAccount,
    caption: state.caption,
    captionCheck: state.captionCheck,
    hashtags: state.hashtags,
    origin: state.origin,
    cover: { typo: { ...state.cover.typo }, lettering: state.cover.lettering, layout: state.cover.layout, seed: state.cover.seed, photoColor: state.cover.photoColor, credit: state.cover.credit, creditMark: state.cover.creditMark, ...slotPart(state.cover) },
    ctaSlot: { layout: state.ctaLayout, ...slotPart(state.ctaSlot) },
    bodies: state.bodies.map((b) => ({
      id: b.id, text: b.text, layout: b.layout, credit: b.credit, creditMark: b.creditMark, textPos: b.textPos, textStyle: b.textStyle, item: { ...b.item },
      schedule: b.schedule ? JSON.parse(JSON.stringify(b.schedule)) : b.schedule,
      ...slotPart(b),
    })),
  };
}

const keyOf = (snap) => JSON.stringify(snap, (k, v) => {
  if (k === 'origin') return v?.at ?? 0;
  return k === 'image' || k === 'lettering' ? imageKey(v) : v;
});

function applySlot(slot, part) {
  slot.image = part.image;
  slot.source = part.source;
  slot.check = part.check;
  slot.isBase = part.isBase;
  slot.aiAt = part.aiAt;
  slot.focus = { ...part.focus };
  slot.stickers = part.stickers.map((st) => ({ ...st }));
  slot.status = part.image ? 'done' : 'idle';
  slot.error = '';
}

function restore(snap) {
  state.title = snap.title;
  state.cta = snap.cta;
  state.ctaAccount = snap.ctaAccount;
  state.caption = snap.caption;
  state.captionCheck = snap.captionCheck;
  state.hashtags = snap.hashtags;
  state.origin = snap.origin ?? null;
  state.cover.layout = snap.cover.layout;
  state.cover.seed = snap.cover.seed ?? 0;
  state.cover.typo = { ...snap.cover.typo };
  state.cover.lettering = snap.cover.lettering;
  state.cover.photoColor = Boolean(snap.cover.photoColor);
  state.cover.credit = snap.cover.credit;
  state.cover.creditMark = snap.cover.creditMark !== false;
  applySlot(state.cover, snap.cover);
  state.ctaLayout = snap.ctaSlot.layout;
  applySlot(state.ctaSlot, snap.ctaSlot);
  const byId = new Map(state.bodies.map((b) => [b.id, b]));
  state.bodies = snap.bodies.map((sb) => {
    const b = byId.get(sb.id) ?? makeSlot(sb.id);
    b.text = sb.text;
    b.layout = sb.layout;
    b.credit = sb.credit;
    b.creditMark = sb.creditMark !== false;
    b.textPos = sb.textPos ?? 'bottom';
    b.textStyle = sb.textStyle ?? 'shadow';
    b.schedule = sb.schedule ? JSON.parse(JSON.stringify(sb.schedule)) : sb.schedule;
    b.item = normalizeItem(sb.item);
    applySlot(b, sb);
    return b;
  });
  current = snap;
  currentKey = keyOf(snap);
  saveDraft();
  renderCaption();
  updateActions();
  scheduleRender();
  updateButtons();
}

/** 상태가 바뀌었을 수 있음 → 잠시 뒤 비교해서 바뀌었으면 한 단계 기록 */
function touched() {
  clearTimeout(timer);
  timer = setTimeout(record, WAIT);
}

function record() {
  if (!current) return;
  const snap = snapshot();
  const key = keyOf(snap);
  if (key === currentKey) return;
  undoStack.push(current);
  if (undoStack.length > LIMIT) undoStack.shift();
  redoStack.length = 0;
  current = snap;
  currentKey = key;
  updateButtons();
}

const busy = () => state.cover.letterStatus === 'loading' || [state.cover, ...state.bodies].some((s) => s.status === 'loading');

function step(from, to) {
  clearTimeout(timer);
  record(); // 아직 기록 안 된 변경이 있으면 먼저 기록
  if (!from.length) return;
  if (busy()) {
    notify('이미지를 만드는 중에는 되돌릴 수 없어요. 끝난 뒤에 다시 시도하세요.', 'error');
    return;
  }
  to.push(current);
  restore(from.pop());
}

export const undo = () => step(undoStack, redoStack);
export const redo = () => step(redoStack, undoStack);

function updateButtons() {
  $('undoBtn').disabled = !undoStack.length;
  $('redoBtn').disabled = !redoStack.length;
}

const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

export function initHistory() {
  current = snapshot();
  currentKey = keyOf(current);
  touchListeners.add(touched);
  $('undoBtn').addEventListener('click', undo);
  $('redoBtn').addEventListener('click', redo);
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || isTyping(document.activeElement)) return;
    if (document.querySelector('dialog[open]')) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); }
  });
  updateButtons();
}
