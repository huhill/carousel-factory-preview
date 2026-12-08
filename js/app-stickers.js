// 스티커 붙이기 화면 동작
//  - 카드 아래 '스티커' 버튼으로 이미지(누끼 PNG 등)를 올리면 카드 가운데에 붙음
//  - 스티커를 누르면 선택: 끌어서 이동, 오른쪽 아래 손잡이로 크기, 위쪽 ↻ 손잡이로 회전, ✕ 로 삭제 (Delete 키도 가능)
//  - 사진처럼 메모리에만 있음 (새로고침하면 사라짐). PNG·ZIP·릴스에 함께 들어감

import { DEFAULT_EFFECT, defaultLayer, hitSticker, STICKER_EFFECTS, STICKER_LAYERS, stickerSize } from './stickers.js?v=20261208103407';
import { loadImage } from './render.js?v=20261208103407';
import { touched } from './app-state.js?v=20261208103407';
import { notify } from './app-ui.js?v=20261208103407';

const MAX_SIDE = 1024;
let uid = 0;
let selected = null; // { card, slot, id }

/** 파일 → 긴 변 1024px 이하 이미지 (투명 유지) */
async function readSticker(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * scale));
    c.height = Math.max(1, Math.round(img.naturalHeight * scale));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await loadImage(c.toDataURL('image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function addStickers(card, slot, files, rerender) {
  const list = [...files].filter((f) => f.type.startsWith('image/'));
  if (!list.length) return notify('이미지 파일만 스티커로 붙일 수 있어요.', 'error');
  slot.stickers ??= [];
  for (const [i, file] of list.entries()) {
    try {
      const image = await readSticker(file);
      const st = { id: `st-${++uid}`, image, x: 0.5 + i * 0.04, y: 0.5 + i * 0.04, w: 0.35, rot: 0, effect: DEFAULT_EFFECT, layer: defaultLayer(slot.id) };
      slot.stickers.push(st);
      select(card, slot, st.id);
    } catch {
      notify('스티커 이미지를 열 수 없습니다. PNG·JPG 파일로 넣어주세요.', 'error');
    }
  }
  rerender();
  touched();
}

function select(card, slot, id) {
  const prev = selected;
  selected = id ? { card, slot, id } : null;
  if (prev && prev.card !== card) positionStickerBox(prev.card, prev.slot);
  positionStickerBox(card, slot);
}

const current = (slot) => (selected && selected.slot === slot ? slot.stickers?.find((s) => s.id === selected.id) : null);

/** 선택 상자를 스티커 위치에 맞춤 (카드를 다시 그릴 때마다 부름) */
export function positionStickerBox(card, slot) {
  const box = card.stickerBox;
  const st = current(slot);
  card.stickerRow.hidden = !st;
  if (!st) { box.hidden = true; return; }
  if (document.activeElement !== card.stickerEffect) card.stickerEffect.value = st.effect ?? DEFAULT_EFFECT;
  if (document.activeElement !== card.stickerLayer) card.stickerLayer.value = st.layer === 'back' ? 'back' : 'front';
  const W = card.canvas.width;
  const H = card.canvas.height;
  const { w, h } = stickerSize(st, W);
  box.hidden = false;
  box.style.left = `${st.x * 100}%`;
  box.style.top = `${st.y * 100}%`;
  box.style.width = `${(w / W) * 100}%`;
  box.style.height = `${(h / H) * 100}%`;
  box.style.transform = `translate(-50%, -50%) rotate(${st.rot}rad)`;
}

function removeSelected() {
  if (!selected) return;
  const { card, slot, id } = selected;
  slot.stickers = slot.stickers.filter((s) => s.id !== id);
  selected = null;
  positionStickerBox(card, slot);
  card.rerender();
  touched();
}

/** 카드 하나에 스티커 동작을 붙임 */
export function initCardStickers(card, slot, rerender) {
  card.rerender = rerender;
  const { canvas, stickerBox: box } = card;
  const toCanvas = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (canvas.width / r.width), y: (e.clientY - r.top) * (canvas.height / r.height) };
  };

  card.stickerEffect.innerHTML = STICKER_EFFECTS.map((o) => `<option value="${o.id}">${o.label}</option>`).join('');
  card.stickerEffect.addEventListener('change', () => {
    const st = current(slot);
    if (!st) return;
    st.effect = card.stickerEffect.value;
    touched();
  });
  card.stickerLayer.innerHTML = STICKER_LAYERS.map((o) => `<option value="${o.id}">${o.label}</option>`).join('');
  card.stickerLayer.addEventListener('change', () => {
    const st = current(slot);
    if (!st) return;
    st.layer = card.stickerLayer.value;
    rerender();
    touched();
  });
  card.stickerInput.addEventListener('change', () => {
    const files = card.stickerInput.files;
    if (files?.length) addStickers(card, slot, [...files], rerender);
    card.stickerInput.value = '';
  });

  // 끌기: 이동(move) 또는 크기·회전(transform)
  let drag = null;
  const begin = (e, mode) => {
    const st = current(slot);
    if (!st) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = toCanvas(e);
    const cx = st.x * canvas.width;
    const cy = st.y * canvas.height;
    drag = {
      mode, pointerId: e.pointerId, start: pt, x: st.x, y: st.y, w: st.w, rot: st.rot,
      dist: Math.hypot(pt.x - cx, pt.y - cy), angle: Math.atan2(pt.y - cy, pt.x - cx),
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  const move = (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const st = current(slot);
    if (!st) return;
    const pt = toCanvas(e);
    if (drag.mode === 'move') {
      st.x = Math.min(1.2, Math.max(-0.2, drag.x + (pt.x - drag.start.x) / canvas.width));
      st.y = Math.min(1.2, Math.max(-0.2, drag.y + (pt.y - drag.start.y) / canvas.height));
    } else if (drag.mode === 'scale') {
      const cx = st.x * canvas.width;
      const cy = st.y * canvas.height;
      const dist = Math.hypot(pt.x - cx, pt.y - cy);
      st.w = Math.min(2, Math.max(0.05, drag.w * (dist / (drag.dist || 1))));
    } else {
      const cx = st.x * canvas.width;
      const cy = st.y * canvas.height;
      let rot = drag.rot + Math.atan2(pt.y - cy, pt.x - cx) - drag.angle;
      // 0·90·180도 근처에서는 살짝 달라붙음
      const snap = Math.round(rot / (Math.PI / 2)) * (Math.PI / 2);
      if (Math.abs(rot - snap) < 0.06) rot = snap;
      st.rot = rot;
    }
    positionStickerBox(card, slot);
    rerender();
  };
  const end = (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    drag = null;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    touched();
  };

  box.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.sticker-del')) return;
    const mode = e.target.closest('.sticker-handle') ? 'scale' : e.target.closest('.sticker-rotate') ? 'rotate' : 'move';
    begin(e, mode);
  });
  box.querySelector('.sticker-del').addEventListener('click', (e) => { e.stopPropagation(); removeSelected(); });

  // 카드에서 스티커를 누르면 선택 (마우스는 바로 끌기까지). 사진 이동·글자 수정보다 먼저 처리
  let swallowClick = false;
  canvas.addEventListener('pointerdown', (e) => {
    const pt = toCanvas(e);
    const st = hitSticker(slot.stickers, pt, canvas.width, canvas.height);
    if (!st) return;
    if (st.layer === 'back' && card.textBoxes?.some((b) => pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h && b.field !== 'schedule')) return;
    e.stopImmediatePropagation();
    swallowClick = true;
    select(card, slot, st.id);
    if (e.pointerType === 'mouse') begin(e, 'move');
  }, true);
  canvas.addEventListener('click', (e) => {
    if (!swallowClick) return;
    swallowClick = false;
    e.stopImmediatePropagation();
  }, true);
}

// 바깥을 누르면 선택 해제, Delete/Backspace 로 삭제
document.addEventListener('pointerdown', (e) => {
  if (!selected) return;
  if (e.target.closest?.('.sticker-box, .sticker-row')) return;
  const { card, slot } = selected;
  selected = null;
  positionStickerBox(card, slot);
});
document.addEventListener('keydown', (e) => {
  if (!selected || (e.key !== 'Delete' && e.key !== 'Backspace')) return;
  const el = document.activeElement;
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
  e.preventDefault();
  removeSelected();
});
