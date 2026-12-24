// 글자 배치: 타이포그래피 글자를 낱말·글자·줄 단위로 골라 옮기고, 키우고, 돌림
//  - '글자 배치'를 켜면 글자를 눌러 고름 → 끌어서 이동, 오른쪽 아래 손잡이로 크기, 위쪽 ↻ 로 회전
//  - '묶음 고치기'를 켜면 글자마다 색이 달라지고, 잘못 묶인 조각을 맞는 글자로 끌어다 놓음

import { boundsOf, givePiece, hitLetter, isMoved, moveLetters, splitLettering, STILL, unitOf } from './letter-split.js?v=20261224154943';
import { plainText } from './render.js?v=20261224154943';
import { state } from './app-state.js?v=20261224154943';
import { changed, notify } from './app-ui.js?v=20261224154943';

const bare = (t) => t.replace(/\s/g, '');

/** 그림에 쓴 줄 나눔 (모르면 제목 한 줄) */
function linesOf(typo) {
  const title = typo.title || plainText(state.title).trim();
  return typo.lines.length && bare(typo.lines.join('')) === bare(title) ? typo.lines : title.split('\n');
}

/** 카드에 글자 배치 동작을 붙임. draw = 이 카드를 곧 다시 그리기 */
export function initLetters(card, slot, draw) {
  const { canvas, letterBox: box, typo: ui } = card;
  card.letters = null; // 켜져 있으면 { picked: 글자 번호들, fixing }
  const reach = () => 10 / Math.max(1, canvas.clientWidth) * (canvas.width / card.letterFrame.w);
  const at = (e) => {
    const r = canvas.getBoundingClientRect();
    const f = card.letterFrame;
    return { x: ((e.clientX - r.left) * (canvas.width / r.width) - f.x) / f.w, y: ((e.clientY - r.top) * (canvas.height / r.height) - f.y) / f.w };
  };
  const setSplit = (split) => { slot.typo = { ...slot.typo, split }; draw(); };
  const hit = (e) => { const p = at(e); return hitLetter(slot.typo.split, p.x, p.y, reach()); };

  ui.arrange.addEventListener('click', async () => {
    if (card.letters) { card.letters = null; changed(); return; }
    card.painting = false;
    if (!slot.typo.split) {
      ui.arrange.disabled = true;
      ui.arrange.textContent = '글자 나누는 중…';
      await new Promise((r) => { setTimeout(r, 30); }); // 안내가 먼저 보이게
      const img = slot.lettering;
      let split = null;
      try { split = splitLettering(img, linesOf(slot.typo)); } catch (e) { console.warn('글자 나누기 실패', e); }
      ui.arrange.disabled = false;
      if (slot.lettering !== img) return;
      if (!split) { draw(); return notify('글자를 나누지 못했어요. 글자를 다시 뽑아보세요.', 'error'); }
      slot.typo = { ...slot.typo, split };
    }
    card.letters = { picked: [], fixing: false };
    changed();
  });
  ui.unit.addEventListener('change', () => {
    if (card.letters?.picked.length) card.letters.picked = unitOf(slot.typo.split, card.letters.picked[0], ui.unit.value);
    draw();
  });
  ui.fix.addEventListener('click', () => {
    if (!card.letters) return;
    card.letters = { picked: [], fixing: !card.letters.fixing };
    draw();
  });
  ui.home.addEventListener('click', () => {
    if (card.letters) card.letters.picked = [];
    setSplit({ ...slot.typo.split, moves: slot.typo.split.moves.map(() => STILL) });
    changed();
  });

  let drag = null;
  const begin = (e, mode) => {
    const { split } = slot.typo;
    const letters = card.letters.picked;
    const b = boundsOf(split, letters);
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const p = at(e);
    drag = { mode, id: e.pointerId, split, letters, p, b, dist: Math.hypot(p.x - b.cx, p.y - b.cy), angle: Math.atan2(p.y - b.cy, p.x - b.cx) };
    listen(true);
  };
  const listen = (on) => {
    const f = on ? 'addEventListener' : 'removeEventListener';
    window[f]('pointermove', move, true);
    window[f]('pointerup', end, true);
    window[f]('pointercancel', end, true);
  };
  const move = (e) => {
    if (!drag || e.pointerId !== drag.id || drag.mode === 'give') return;
    if (!card.letters || !card.letterFrame) return end(e);
    const p = at(e);
    const { b, split, letters } = drag;
    const change = { cx: b.cx, cy: b.cy };
    if (drag.mode === 'move') { change.dx = p.x - drag.p.x; change.dy = p.y - drag.p.y; }
    else if (drag.mode === 'scale') {
      const now = split.moves[letters[0] - 1][0];
      change.scale = Math.min(4 / now, Math.max(0.25 / now, Math.hypot(p.x - b.cx, p.y - b.cy) / (drag.dist || 1)));
    } else {
      const to = b.rot + Math.atan2(p.y - b.cy, p.x - b.cx) - drag.angle;
      const snap = Math.round(to / (Math.PI / 2)) * (Math.PI / 2); // 0·90·180도 근처에서는 살짝 달라붙음
      change.rot = (Math.abs(to - snap) < 0.05 ? snap : to) - b.rot;
    }
    // 카드 밖으로 놓쳐 버리지 않게 가운데가 카드 안에 있게
    const f = card.letterFrame;
    const inX = (v) => Math.min((canvas.width - f.x) / f.w, Math.max(-f.x / f.w, v));
    const inY = (v) => Math.min((canvas.height - f.y) / f.w, Math.max(-f.y / f.w, v));
    if (change.dx != null) { change.dx = inX(b.cx + change.dx) - b.cx; change.dy = inY(b.cy + change.dy) - b.cy; }
    drag.moved = true;
    setSplit(moveLetters(split, letters, change));
  };
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { mode, from, moved } = drag;
    drag = null;
    listen(false);
    if (mode !== 'give') { if (moved) changed(); return; }
    if (e.type !== 'pointerup' || !card.letters || !card.letterFrame) return;
    const to = hit(e);
    if (!to || to.letter === from.letter) return;
    const { split } = slot.typo;
    setSplit(givePiece(slot.lettering, split, from.x, from.y, from.letter, to.letter));
    changed();
  };

  // 켜져 있는 동안은 글자·사진을 누르는 다른 동작보다 먼저
  canvas.addEventListener('pointerdown', (e) => {
    if (!card.letters || !card.letterFrame || !slot.typo.split || card.editing || e.button > 0 || drag) return;
    const found = hit(e);
    e.stopImmediatePropagation();
    if (found) e.preventDefault();
    if (card.letters.fixing) {
      if (!found) return;
      drag = { mode: 'give', id: e.pointerId, from: found };
      listen(true);
      return;
    }
    card.letters.picked = found ? unitOf(slot.typo.split, found.letter, ui.unit.value) : [];
    draw();
    if (found) begin(e, 'move');
  }, true);
  canvas.addEventListener('pointermove', (e) => {
    if (!card.letters || !card.letterFrame || !slot.typo.split) return;
    e.stopImmediatePropagation();
    if (e.pointerType === 'mouse') canvas.style.cursor = hit(e) ? (card.letters.fixing ? 'grab' : 'move') : '';
  }, true);
  canvas.addEventListener('click', (e) => { if (card.letters) e.stopImmediatePropagation(); }, true);
  canvas.addEventListener('dblclick', (e) => { if (card.letters) e.stopImmediatePropagation(); }, true);
  box.addEventListener('pointerdown', (e) => {
    if (!card.letters || drag || e.button > 0) return;
    if (e.target.closest('.sticker-handle')) return begin(e, 'scale');
    if (e.target.closest('.sticker-rotate')) return begin(e, 'rotate');
    // 상자 안이라도 다른 글자를 누르면 그 글자를 고름
    const found = hit(e);
    if (found && !card.letters.picked.includes(found.letter)) { card.letters.picked = unitOf(slot.typo.split, found.letter, ui.unit.value); draw(); }
    begin(e, 'move');
  });
}

/** 고른 글자 둘레에 상자를 맞춤 (카드를 다시 그릴 때마다) */
export function placeLetterBox(card, slot) {
  const { letterBox: box, letters, letterFrame: f, canvas } = card;
  const { split } = slot.typo ?? {};
  const b = letters && !letters.fixing && letters.picked.length && f && split ? boundsOf(split, letters.picked) : null;
  box.hidden = !b;
  if (!b) return;
  box.style.left = `${((f.x + b.cx * f.w) / canvas.width) * 100}%`;
  box.style.top = `${((f.y + b.cy * f.w) / canvas.height) * 100}%`;
  box.style.width = `${((b.w * f.w) / canvas.width) * 100}%`;
  box.style.height = `${((b.h * f.w) / canvas.height) * 100}%`;
  box.style.transform = `translate(-50%, -50%) rotate(${b.rot}rad)`;
}

/** 글자 배치 줄의 버튼 상태 */
export function updateLetters(card, slot, busy) {
  const { typo: ui } = card;
  const { split } = slot.typo;
  if (!slot.lettering || busy || !split) card.letters = null;
  const on = Boolean(card.letters);
  card.root.classList.toggle('arranging', on);
  ui.arrangeRow.hidden = !slot.lettering;
  if (!ui.arrange.disabled || busy) ui.arrange.textContent = on ? '배치 끝내기' : '글자 배치';
  ui.arrange.disabled = busy;
  ui.arrange.setAttribute('aria-pressed', String(on));
  ui.unit.hidden = !on || card.letters.fixing;
  ui.fix.hidden = !on;
  ui.fix.textContent = card.letters?.fixing ? '묶음 고치기 끝' : '묶음 고치기';
  ui.fix.setAttribute('aria-pressed', String(Boolean(card.letters?.fixing)));
  ui.home.hidden = !isMoved(split) || Boolean(card.letters?.fixing);
  if (!on) return '';
  return card.letters.fixing ? '같은 색이 한 글자예요 · 잘못 묶인 조각을 맞는 글자로 끌어다 놓으세요' : '글자를 눌러 고른 뒤 끌어서 옮기고, 손잡이로 키우거나 돌려요';
}
