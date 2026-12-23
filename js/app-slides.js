// 장 관리: 추가 · 삭제 · 순서 끌기 · 형식 변경 · 일정 공지 편집

import { MAX_BODY_COUNT, SCHEDULE_DEFAULTS } from './config.js?v=20261223150213';
import { $, COLOR_SWATCHES, curationStyle, isItemLayout, layoutById, makeBody, MAX_SCHEDULE_ROWS, saveDraft, slides, state } from './app-state.js?v=20261223150213';
import { changed } from './app-ui.js?v=20261223150213';
import { cards, renderNow } from './app-cards.js?v=20261223150213';

export function openScheduleEditor(body) {
  renderScheduleEditor($('scheduleEditor'), body);
  const dialog = $('scheduleDialog');
  if (!dialog.open) dialog.showModal();
}

export function setBodyLayout(body, layout) {
  body.layout = layoutById(layout).id;
  // 큐레이션 A·B·C 는 세트가 한 모양이어야 하므로, 한 장에서 바꾸면 항목 장 모두 같이 바꿈
  if (isItemLayout(body.layout)) {
    state.settings.curStyle = body.layout;
    for (const b of state.bodies) if (isItemLayout(b.layout)) b.layout = body.layout;
  }
  if (body.layout === 'schedule' && !body.schedule.rows.length) {
    body.schedule.rows = SCHEDULE_DEFAULTS.labels.map((label) => ({ label, value: '' }));
  }
  changed();
  if (body.layout === 'schedule') openScheduleEditor(body);
}

export function addBodySlide() {
  if (state.bodies.length >= MAX_BODY_COUNT) return;
  // 큐레이션 세트면 항목 장을 정리 장 앞에
  const list = state.bodies.findIndex((b) => b.layout === 'curList');
  const at = list < 0 ? state.bodies.length : list;
  const item = isItemLayout(state.bodies[at - 1]?.layout ?? '');
  const body = makeBody('', item ? curationStyle() : undefined);
  state.bodies.splice(item ? at : state.bodies.length, 0, body);
  changed();
  // 새 장이 그려진 뒤 바로 입력 시작
  setTimeout(() => {
    const card = cards.get(body.id);
    card?.root.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    card?.startEdit(item ? 'name' : 'text');
  }, 60);
}

/**
 * 본문 카드 순서 바꾸기: 도구 막대의 손잡이(⠿ #번호)를 잡고 다른 본문 카드 위로 끌기.
 * 마우스·터치 모두 포인터 이벤트로 처리 (손잡이는 touch-action: none 이라 끄는 동안 화면이 밀리지 않음).
 * 썸네일과 CTA 는 맨 앞·맨 뒤 고정.
 */
export function enableReorder(card, body) {
  let drag = null;
  const onMove = (e) => {
    if (!drag) return;
    if (!drag.active) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      drag.active = true;
      card.root.classList.add('reordering');
      document.body.classList.add('is-reordering');
    }
    e.preventDefault();
    // 손가락·커서 아래의 본문 카드를 찾아 그 자리로 이동
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest('.slide-card');
    const target = under && state.bodies.find((b) => b.id === under.dataset.id);
    if (target && target !== body) {
      const from = state.bodies.indexOf(body);
      const to = state.bodies.indexOf(target);
      state.bodies.splice(from, 1);
      state.bodies.splice(to, 0, body);
      renderNow();
      saveDraft();
    }
    // 모바일 좌우 넘김 화면: 가장자리로 끌면 자동으로 넘김
    const strip = $('slides');
    if (strip.scrollWidth > strip.clientWidth) {
      const r = strip.getBoundingClientRect();
      if (e.clientX < r.left + 40) strip.scrollBy({ left: -24 });
      else if (e.clientX > r.right - 40) strip.scrollBy({ left: 24 });
    }
  };
  const onUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    card.root.classList.remove('reordering');
    document.body.classList.remove('is-reordering');
    drag = null;
  };
  // 휴대폰에서 꾹 눌렀을 때 글자 선택·복사 메뉴가 뜨지 않게
  const blockNative = (e) => { if (card.handle.classList.contains('draggable')) e.preventDefault(); };
  card.handle.addEventListener('touchstart', blockNative, { passive: false });
  card.handle.addEventListener('contextmenu', blockNative);
  card.handle.addEventListener('selectstart', blockNative);
  card.handle.addEventListener('pointerdown', (e) => {
    if (!card.handle.classList.contains('draggable') || e.button > 0) return;
    e.preventDefault();
    drag = { x: e.clientX, y: e.clientY, active: false };
    // 카드가 다시 그려지며 DOM 에서 잠깐 빠져도 끊기지 않도록 창 전체에서 추적
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
}

export function removeBody(body) {
  if (state.bodies.length <= 1) return;
  const i = state.bodies.indexOf(body);
  if (!confirm(`#${i + 2} 장을 삭제할까요?`)) return;
  state.bodies = state.bodies.filter((b) => b !== body);
  changed();
}

export let addTile = null;
export function getAddTile() {
  if (!addTile) {
    addTile = document.createElement('div');
    addTile.className = 'add-tile';
    addTile.dataset.id = 'add';
    addTile.innerHTML = '<button type="button" class="add-slide">+ 본문 장 추가</button>';
    addTile.querySelector('button').addEventListener('click', addBodySlide);
  }
  addTile.querySelector('button').disabled = state.bodies.length >= MAX_BODY_COUNT;
  return addTile;
}

/** 일정 공지 입력: 항목/일정 행 + 캡션 + 색 선택 */
export function renderScheduleEditor(el, body) {
  const sc = body.schedule;
  const swatches = (key) => COLOR_SWATCHES
    .map((c) => `<button type="button" class="swatch" data-key="${key}" data-color="${c}" style="background:${c}" aria-label="${c}"></button>`)
    .join('');
  el.innerHTML = `
    <div class="sched-head"><span>항목</span><span>일정</span></div>
    <div class="sched-rows"></div>
    <button type="button" class="ghost wide sched-add">+ 항목 추가</button>
    <label class="field sched-captions">
      <span>*캡션 <small>한 줄에 하나씩 · 앞에 *가 자동으로 붙어요</small></span>
      <textarea rows="3" placeholder="본 행사는 선착순으로 접수되며, …"></textarea>
    </label>
    <div class="sched-colors">
      <div class="color-row">
        <span>항목 띠 색</span>
        <input type="color" data-key="bandColor" aria-label="항목 띠 색">
        ${swatches('bandColor')}
      </div>
      <div class="color-row">
        <span>캡션 색</span>
        <input type="color" data-key="captionColor" aria-label="캡션 색">
        ${swatches('captionColor')}
      </div>
    </div>
    <small class="hint">일정 칸에서 줄을 바꾸면 둘째 줄부터 회색 보조 문구가 됩니다. **별표 두 개** 사이 글자는 굵게 표시돼요.</small>`;

  const rowsEl = el.querySelector('.sched-rows');
  const addBtn = el.querySelector('.sched-add');
  const fitRows = (ta) => { ta.rows = Math.max(1, ta.value.split('\n').length); };

  const drawRows = () => {
    rowsEl.innerHTML = '';
    sc.rows.forEach((row, r) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'sched-row';
      rowEl.innerHTML = `
        <input class="sched-label" maxlength="10" placeholder="항목" aria-label="항목 ${r + 1}">
        <textarea class="sched-value" rows="1" placeholder="일정·내용" aria-label="일정 ${r + 1}"></textarea>
        <button type="button" class="ghost icon" aria-label="항목 ${r + 1} 삭제">✕</button>`;
      const [label, value, del] = [rowEl.children[0], rowEl.children[1], rowEl.children[2]];
      label.value = row.label;
      value.value = row.value;
      fitRows(value);
      label.addEventListener('input', () => { row.label = label.value; changed(); });
      value.addEventListener('input', () => { row.value = value.value; fitRows(value); changed(); });
      del.addEventListener('click', () => { sc.rows.splice(r, 1); drawRows(); changed(); });
      rowsEl.appendChild(rowEl);
    });
    addBtn.disabled = sc.rows.length >= MAX_SCHEDULE_ROWS;
  };
  addBtn.addEventListener('click', () => {
    sc.rows.push({ label: '', value: '' });
    drawRows();
    changed();
    rowsEl.lastElementChild?.querySelector('input')?.focus();
  });

  const captions = el.querySelector('.sched-captions textarea');
  captions.value = sc.captions;
  captions.addEventListener('input', () => { sc.captions = captions.value; changed(); });

  const colorInputs = [...el.querySelectorAll('input[type="color"]')];
  const syncColors = () => colorInputs.forEach((input) => { input.value = sc[input.dataset.key]; });
  colorInputs.forEach((input) => input.addEventListener('input', () => { sc[input.dataset.key] = input.value; changed(); }));
  el.querySelectorAll('.swatch').forEach((btn) => btn.addEventListener('click', () => {
    sc[btn.dataset.key] = btn.dataset.color;
    syncColors();
    changed();
  }));
  syncColors();
  drawRows();
}
