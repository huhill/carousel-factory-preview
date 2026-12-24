// 카드: 그리기 · 상태 표시 · 카드 위 글자 편집 · 사진 위치/크기 조정

import { issueText, liveIssues } from './fact-check.js?v=20261224163610';
import { BRAND, COVER_LAYOUTS, CREDIT_FONT, CTA_LAYOUTS, IMAGE_TEXT_POS, IMAGE_TEXT_STYLES, ITEM_FITS, SLIDE_LAYOUTS } from './config.js?v=20261224163610';
import { formatKrw, formatUsd } from './pricing.js?v=20261224163610';
import { PLACEHOLDERS, plainText, renderSlide, ZOOM_MAX, ZOOM_MIN } from './render.js?v=20261224163610';
import { CUR_PLACEHOLDERS } from './curation.js?v=20261224163610';
import { loadGlyphs } from './fonts.js?v=20261224163610';
import { COLLAGE_FONTS } from './collage.js?v=20261224163610';
import { isPixel } from './pixel.js?v=20261224163610';
import {
  touched,
  $,
  canHoldImage,
  CENTER,
  clamp01,
  CREDIT_LAYOUTS,
  currentFonts,
  currentSize,
  effectiveColors,
  hasContent,
  isItemLayout,
  isTouchDevice,
  isUploaded,
  layoutById,
  slides,
  state,
  canPickBase,
  checkedText,
  setToneBase,
  toneBase,
  UPSCALE_WARN,
  drawsImage,
  usesImage,
} from './app-state.js?v=20261224163610';
import { changed, notify } from './app-ui.js?v=20261224163610';
import { enableReorder, getAddTile, openScheduleEditor, removeBody, setBodyLayout } from './app-slides.js?v=20261224163610';
import { openPhotos } from './app-photos.js?v=20261224163610';
import { dropAutoCredit, hasFiles, setUploadedImage } from './app-media.js?v=20261224163610';
import { clearLogo, setLogo } from './app-logo.js?v=20261224163610';
import { drawStickers } from './stickers.js?v=20261224163610';
import { initCardStickers, positionStickerBox } from './app-stickers.js?v=20261224163610';
import { initLetters, placeLetterBox } from './app-letters.js?v=20261224163610';
import { drawGroups, hitLetter } from './letter-split.js?v=20261224163610';
import { pickPiece } from './letter-paint.js?v=20261224163610';
import { initTypoRow, updateTypoRow } from './app-typo.js?v=20261224163610';
import { generate, updateActions } from './app-generate.js?v=20261224163610';
import { canvasBlob, downloadBlob, exportLabel, fileName, fileStem } from './app-export.js?v=20261224163610';

// ── 미리보기 ───────────────────────────────────

export const cards = new Map(); // slot.id → { root, canvas, overlay, msg, regen, label }

export function syncCards() {
  const list = slides();
  const container = $('slides');
  const wanted = list.map((s) => s.slot.id);
  wanted.splice(wanted.length - 1, 0, 'add');
  const current = [...container.children].map((el) => el.dataset.id);
  if (wanted.join() !== current.join()) {
    container.innerHTML = '';
    for (const id of wanted) {
      if (id === 'add') { container.appendChild(getAddTile()); continue; }
      let card = cards.get(id);
      if (!card) {
        card = createCard(list.find((sl) => sl.slot.id === id).slot);
        cards.set(id, card);
      }
      container.appendChild(card.root);
    }
    for (const id of cards.keys()) if (!wanted.includes(id)) cards.delete(id);
  }
  getAddTile();
  return list;
}

export function createCard(slot) {
  const root = document.createElement('article');
  root.className = 'slide-card';
  root.dataset.id = slot.id;
  root.innerHTML = `
    <div class="card-tools">
      <span class="drag-handle" title="끌어서 순서 바꾸기" aria-label="끌어서 순서 바꾸기">
        <svg viewBox="0 0 12 16" width="10" height="14" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="3" r="1.4"/><circle cx="9" cy="3" r="1.4"/><circle cx="3" cy="8" r="1.4"/><circle cx="9" cy="8" r="1.4"/><circle cx="3" cy="13" r="1.4"/><circle cx="9" cy="13" r="1.4"/></g></svg>
        <span class="label"></span>
      </span>
      <select class="title-select" aria-label="타이틀 후보" hidden></select>
      <select class="layout-select" aria-label="형식" hidden>
        ${(slot.id === 'cover' ? COVER_LAYOUTS : slot.id === 'cta' ? CTA_LAYOUTS : SLIDE_LAYOUTS).map((l) => `<option value="${l.id}"${l.hidden ? ' hidden' : ''}>${l.label}</option>`).join('')}
      </select>
      <span class="counter" hidden></span>
      <span class="format-tools" aria-label="선택한 글자 꾸미기">
        <button type="button" class="ghost icon tool fmt-btn fmt-mark" data-fmt="==" title="형광펜 (Ctrl+Shift+H)" aria-label="형광펜">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4.5 2.5v5a3.5 3.5 0 0 0 7 0v-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect class="fmt-bar" x="2" y="12.2" width="12" height="2.6" rx="1.2"/></svg>
        </button>
        <button type="button" class="ghost icon tool fmt-btn fmt-bold" data-fmt="**" title="굵게 (Ctrl+B)" aria-label="굵게">B</button>
        <button type="button" class="ghost icon tool fmt-btn fmt-italic" data-fmt="__" title="기울임 (Ctrl+I) · 한글은 글자를 기울여 흉내 냄" aria-label="기울임">I</button>
      </span>
      <span class="tools-spacer"></span>
      <button type="button" class="ghost icon tool" data-act="remove" title="이 장 삭제" aria-label="이 장 삭제">✕</button>
    </div>
    <div class="slide-frame">
      <canvas></canvas>
      <textarea class="inline-edit" rows="1" spellcheck="false" hidden></textarea>
      <div class="sticker-box" hidden>
        <button type="button" class="sticker-del" title="스티커 삭제 (Delete)" aria-label="스티커 삭제">✕</button>
        <span class="sticker-rotate" title="끌어서 회전" aria-hidden="true">↻</span>
        <span class="sticker-handle" title="끌어서 크기" aria-hidden="true"></span>
      </div>
      <div class="sticker-box letter-box" hidden>
        <span class="sticker-rotate" title="끌어서 회전" aria-hidden="true">↻</span>
        <span class="sticker-handle" title="끌어서 크기" aria-hidden="true"></span>
      </div>
      <div class="book-hint" hidden>도서 표지 PNG를 아래 '스티커'로 붙여주세요<small>여러 권도 OK · 이 안내는 저장되지 않아요</small></div>
      <div class="overlay" hidden>생성 중…</div>
      <div class="drop-hint" aria-hidden="true">여기에 사진을 놓으세요</div>
      <div class="adjust-hint" aria-hidden="true">사진을 끌어서 위치를 맞추세요</div>
    </div>
    <div class="slide-meta">
      <span class="msg" hidden></span>
      <div class="fact-row" hidden><span></span><button type="button" class="ghost icon" title="원문과 비교해 문제가 없으면 표시를 지웁니다">확인함</button></div>
      <span class="usage" hidden></span>
      <div class="typo-row" hidden></div>
      <label class="subtitle-row" hidden>
        <span>보조 문구</span>
        <input class="subtitle-input" maxlength="60" spellcheck="false" placeholder="제목 밑 작은 글씨 · 비워두면 표시 안 함">
      </label>
      <label class="credit-row" hidden>
        <span>출처</span>
        <span class="credit-field">
          <span class="credit-mark" aria-hidden="true">ⓒ</span>
          <input class="credit-input" maxlength="60" spellcheck="false" placeholder="비워두면 표시 안 함">
        </span>
      </label>
      <div class="logo-row" hidden>
        <span>로고</span>
        <label class="button-like ghost icon" data-act="logo">로고 넣기<input type="file" accept="image/*" hidden></label>
        <button type="button" class="ghost icon danger-outline" data-act="logo-clear">로고 빼기</button>
        <input class="account-input" maxlength="40" spellcheck="false" placeholder="계정 이름 (로고 아래, 비우면 표시 안 함)">
        <small>로고는 정사각형 가운데로 잘라 동그랗게 들어갑니다</small>
        <small class="cta-empty-hint" hidden>문구 없이 로고만 나가요. 넣으려면 카드 위쪽 빈 곳을 누르세요</small>
      </div>
      <div class="sticker-row" hidden>
        <label title="릴스에서 스티커가 붙는 모양"><span>효과</span><select class="sticker-effect" aria-label="릴스에서 스티커가 붙는 효과"></select></label>
        <label><span>배치</span><select class="sticker-layer" aria-label="스티커 배치 (글자 앞·뒤)"></select></label>
      </div>
      <label class="zoom-row" hidden>
        <span>크기</span>
        <input type="range" min="${Math.round(ZOOM_MIN * 100)}" max="${Math.round(ZOOM_MAX * 100)}" step="5" value="100" aria-label="사진 크기">
        <output>100%</output>
      </label>
      <div class="row">
        <button type="button" class="ghost icon" data-act="regen">다시 생성</button>
        <label class="button-like ghost icon" data-act="upload">
          사진 선택<input type="file" accept="image/*" hidden>
        </label>
        <button type="button" class="ghost icon" data-act="find" title="카드 내용으로 사진을 찾아 출처와 함께 넣습니다">사진 찾기</button>
        <button type="button" class="ghost icon danger-outline" data-act="clear">사진 빼기</button>
        <button type="button" class="ghost icon" data-act="adjust">위치 조정</button>
        <label class="button-like ghost icon" data-act="sticker" title="누끼 PNG 등을 카드 위에 붙임">
          스티커<input type="file" accept="image/*" multiple hidden>
        </label>
        <button type="button" class="ghost icon" data-act="save">PNG 저장</button>
        <label class="base-check" title="이 이미지를 톤 기준으로 씁니다. 모두 해제하면 처음 생성된 AI 이미지가 기준" hidden><input type="checkbox">톤 기준</label>
        <button type="button" class="ghost icon" data-act="shuffle" title="글자 조각의 색·기울기·글꼴만 바꿉니다 (무료)" hidden>다시 섞기</button>
        <select class="photo-color imgtext-sel" aria-label="콜라주 사진 색" title="콜라주 사진 색" hidden><option value="">사진 흑백</option><option value="color">사진 컬러</option></select>
        <select class="imgtext-pos imgtext-sel" aria-label="글자 위치" title="글자 위치" hidden></select>
        <select class="imgtext-style imgtext-sel" aria-label="글자 처리" title="글자 처리" hidden></select>
        <select class="item-fit imgtext-sel" aria-label="사진 맞춤" title="사진 맞춤" hidden></select>
      </div>
    </div>`;
  const card = {
    root,
    canvas: root.querySelector('canvas'),
    overlay: root.querySelector('.overlay'),
    label: root.querySelector('.label'),
    msg: root.querySelector('.msg'),
    usage: root.querySelector('.usage'),
    titleSel: root.querySelector('.title-select'),
    creditRow: root.querySelector('.credit-row'),
    subtitleRow: root.querySelector('.subtitle-row'),
    subtitleInput: root.querySelector('.subtitle-input'),
    creditInput: root.querySelector('.credit-input'),
    creditField: root.querySelector('.credit-field'),
    factRow: root.querySelector('.fact-row'),
    baseCheck: root.querySelector('.base-check'),
    zoomRow: root.querySelector('.zoom-row'),
    zoomInput: root.querySelector('.zoom-row input'),
    zoomOut: root.querySelector('.zoom-row output'),
    regen: root.querySelector('[data-act="regen"]'),
    upload: root.querySelector('[data-act="upload"]'),
    fileInput: root.querySelector('[data-act="upload"] input'),
    logoRow: root.querySelector('.logo-row'),
    logoBtn: root.querySelector('[data-act="logo"]'),
    logoInput: root.querySelector('[data-act="logo"] input'),
    logoClear: root.querySelector('[data-act="logo-clear"]'),
    accountInput: root.querySelector('.account-input'),
    shuffle: root.querySelector('[data-act="shuffle"]'),
    photoColor: root.querySelector('.photo-color'),
    imgTextPos: root.querySelector('.imgtext-pos'),
    imgTextStyle: root.querySelector('.imgtext-style'),
    itemFit: root.querySelector('.item-fit'),
    stickerBox: root.querySelector('.sticker-box'),
    letterBox: root.querySelector('.letter-box'),
    bookHint: root.querySelector('.book-hint'),
    ctaEmptyHint: root.querySelector('.cta-empty-hint'),
    stickerRow: root.querySelector('.sticker-row'),
    stickerEffect: root.querySelector('.sticker-effect'),
    stickerLayer: root.querySelector('.sticker-layer'),
    stickerInput: root.querySelector('[data-act="sticker"] input'),
    find: root.querySelector('[data-act="find"]'),
    clear: root.querySelector('[data-act="clear"]'),
    adjust: root.querySelector('[data-act="adjust"]'),
    adjusting: false,
    imageFrame: null,
    letterFrame: null,
    textBoxes: [],
    editing: null,
    editor: root.querySelector('.inline-edit'),
    layoutSel: root.querySelector('.layout-select'),
    counter: root.querySelector('.counter'),
    handle: root.querySelector('.drag-handle'),
    remove: root.querySelector('[data-act="remove"]'),
    save: root.querySelector('[data-act="save"]'),
  };
  const slideOf = () => slides().find((s) => s.slot.id === slot.id);
  if (slot.id === 'cover') initTypoRow(card);
  initCardStickers(card, slot, () => renderCardSoon(slot.id));
  if (slot.id === 'cover') initLetters(card, slot, () => renderCardSoon(slot.id));
  // 이미지 강조형: 글자 위치(상단·중단·하단)와 처리(그림자·띠)
  card.imgTextPos.innerHTML = IMAGE_TEXT_POS.map((o) => `<option value="${o.id}">글자 ${o.label}</option>`).join('');
  card.imgTextStyle.innerHTML = IMAGE_TEXT_STYLES.map((o) => `<option value="${o.id}">${o.label}</option>`).join('');
  card.itemFit.innerHTML = ITEM_FITS.map((o) => `<option value="${o.id}">${o.label}</option>`).join('');
  card.itemFit.addEventListener('change', () => { slot.item.fit = card.itemFit.value; slot.focus = CENTER(); changed(); });
  card.baseCheck.firstElementChild.addEventListener('change', (e) => {
    setToneBase(e.target.checked ? slot : null);
    changed();
    updateActions();
  });
  card.factRow.lastElementChild.addEventListener('click', () => { slot.check = []; changed(); });
  card.photoColor.addEventListener('change', () => { slot.photoColor = card.photoColor.value === 'color'; changed(); });
  card.shuffle.addEventListener('click', () => { slot.seed = (slot.seed ?? 0) + 1; changed(); });
  card.imgTextPos.addEventListener('change', () => { slot.textPos = card.imgTextPos.value; changed(); });
  card.imgTextStyle.addEventListener('change', () => { slot.textStyle = card.imgTextStyle.value; changed(); });

  // 도구 막대 (본문 장만)
  card.layoutSel.addEventListener('change', () => {
    if (slot.id === 'cover') {
      slot.layout = card.layoutSel.value;
      changed();
    } else if (slot.id === 'cta') {
      state.ctaLayout = card.layoutSel.value;
      changed();
    } else {
      setBodyLayout(slot, card.layoutSel.value);
    }
  });
  card.remove.addEventListener('click', () => removeBody(slot));
  card.subtitleInput.addEventListener('input', () => {
    state.cover.subtitle = card.subtitleInput.value;
    changed();
  });
  card.creditInput.addEventListener('input', () => {
    slot.credit = card.creditInput.value;
    // 칸을 비우면 ⓒ는 다시 자동으로 붙음
    if (!slot.credit.trim()) slot.creditMark = true;
    changed();
  });
  // 맨 앞에서 백스페이스 → 이 장의 출처에서 ⓒ 빼기
  card.creditInput.addEventListener('keydown', (e) => {
    const el = card.creditInput;
    if (e.key !== 'Backspace' || slot.creditMark === false) return;
    if (el.selectionStart !== 0 || el.selectionEnd !== 0) return;
    e.preventDefault();
    slot.creditMark = false;
    changed();
  });
  card.logoInput.addEventListener('change', () => {
    const [file] = card.logoInput.files;
    card.logoInput.value = '';
    if (file) setLogo(file);
  });
  card.logoClear.addEventListener('click', clearLogo);
  card.accountInput.addEventListener('input', () => {
    state.ctaAccount = card.accountInput.value;
    changed();
  });
  enableReorder(card, slot);

  // 카드 위에서 바로 글자 수정
  const getText = (field) => (field === 'title' ? state.title : field === 'subtitle' ? state.cover.subtitle : field === 'cta' ? state.cta : field === 'name' || field === 'meta' ? slot.item[field] : slot.text);
  const setText = (field, value) => {
    if (field === 'title') state.title = value;
    else if (field === 'subtitle') state.cover.subtitle = value;
    else if (field === 'cta') state.cta = value;
    else if (field === 'name' || field === 'meta') slot.item[field] = value;
    else slot.text = value;
  };
  const startEdit = (field) => {
    if (card.editing === field) return;
    card.editing = field;
    card.editor.value = getText(field);
    card.editor.hidden = false;
    root.classList.add('editing');
    renderCardSoon(slot.id);
    requestAnimationFrame(() => {
      positionEditor(card);
      card.editor.focus({ preventScroll: true });
      const end = card.editor.value.length;
      card.editor.setSelectionRange(end, end);
      if (isTouchDevice()) {
        // 화면 키보드가 올라온 뒤 입력칸이 가려지지 않게
        setTimeout(() => card.editor.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350);
      }
    });
  };
  const stopEdit = () => {
    if (!card.editing) return;
    card.editing = null;
    card.editor.hidden = true;
    root.classList.remove('editing');
    scheduleRender();
  };
  card.startEdit = startEdit;
  card.editor.addEventListener('input', () => {
    if (!card.editing) return;
    setText(card.editing, card.editor.value);
    changed();
  });
  card.editor.addEventListener('blur', (e) => {
    // 꾸밈 버튼(형광펜·굵게)을 누르느라 포커스가 옮겨간 경우엔 편집을 유지
    if (e.relatedTarget?.closest?.('[data-fmt]') && root.contains(e.relatedTarget)) return;
    stopEdit();
  });
  card.editor.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      card.editor.blur();
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.shiftKey && e.key.toLowerCase() === 'b') { e.preventDefault(); applyFormat('**'); }
    if (mod && !e.shiftKey && e.key.toLowerCase() === 'i') { e.preventDefault(); applyFormat('__'); }
    if (mod && e.shiftKey && e.key.toLowerCase() === 'h') { e.preventDefault(); applyFormat('=='); }
  });

  // 선택한 글자를 ==형광펜== / **굵게** 로 감싸거나, 이미 감싸져 있으면 풀기
  const applyFormat = (marker) => {
    const ed = card.editor;
    if (!card.editing) return;
    let v = ed.value;
    let a = ed.selectionStart;
    let b = ed.selectionEnd;
    if (a === b) {
      // 선택이 없으면 커서가 있는 어절 전체
      while (a > 0 && !/\s/.test(v[a - 1])) a -= 1;
      while (b < v.length && !/\s/.test(v[b])) b += 1;
      if (a === b) return;
    }
    const sel = v.slice(a, b);
    const n = marker.length;
    if (v.slice(a - n, a) === marker && v.slice(b, b + n) === marker) {
      v = v.slice(0, a - n) + sel + v.slice(b + n);
      a -= n;
      b -= n;
    } else if (sel.length >= n * 2 && sel.startsWith(marker) && sel.endsWith(marker)) {
      const inner = sel.slice(n, -n);
      v = v.slice(0, a) + inner + v.slice(b);
      b = a + inner.length;
    } else {
      v = v.slice(0, a) + marker + sel + marker + v.slice(b);
      a += n;
      b += n;
    }
    ed.value = v;
    ed.focus({ preventScroll: true });
    ed.setSelectionRange(a, b);
    ed.dispatchEvent(new Event('input'));
  };
  for (const btn of root.querySelectorAll('[data-fmt]')) {
    // 누르는 순간 바로 적용 (클릭 시점엔 포커스 이동으로 편집이 이미 끝났을 수 있어서)
    // textarea 는 포커스를 잃어도 선택 범위를 기억하므로 그대로 감싸고 다시 포커스
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      applyFormat(btn.dataset.fmt);
    });
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    // 키보드(Tab → Enter)로 누른 경우
    btn.addEventListener('click', (e) => { if (e.detail === 0) applyFormat(btn.dataset.fmt); });
  }

  card.fileInput.addEventListener('change', () => {
    const file = card.fileInput.files?.[0];
    card.fileInput.value = '';
    if (file) setUploadedImage(slot, file);
  });
  card.find.addEventListener('click', () => openPhotos(slot));
  card.clear.addEventListener('click', () => {
    slot.image = null;
    slot.source = null;
    slot.isBase = false;
    slot.focus = CENTER();
    slot.lastUsage = null;
    slot.status = 'idle';
    dropAutoCredit(slot);
    scheduleRender();
  });

  // 사진 위치·크기 맞추기
  //  - 마우스: 사진 위에서 끌어서 이동, Ctrl+휠로 확대/축소(그냥 휠은 화면 스크롤), 더블클릭하면 처음 상태로
  //  - 터치: '위치 조정'을 켠 동안 한 손가락으로 이동, 두 손가락으로 확대/축소
  //  - 공통: 카드 아래 '크기' 슬라이더
  const canvas = card.canvas;
  const toCanvas = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (canvas.width / r.width), y: (e.clientY - r.top) * (canvas.height / r.height) };
  };
  const editable = () => Boolean(slot.image && card.imageFrame && slot.status !== 'loading');
  const inFrame = (pt) => {
    const f = card.imageFrame;
    return editable() && pt.x >= f.x && pt.x <= f.x + f.w && pt.y >= f.y && pt.y <= f.y + f.h;
  };
  const hitText = (pt) => {
    const pad = 16 * (canvas.width / 1080);
    return card.textBoxes.find((b) => pt.x >= b.x - pad && pt.x <= b.x + b.w + pad
      && pt.y >= b.y - pad && pt.y <= b.y + b.h + pad);
  };
  // 타이포그래피 썸네일: 글자 그림을 끌어서 옮김. 글자 앞에 선 주인공 위에서는 주인공이 움직임
  const within = (pt, f) => Boolean(f && pt.x >= f.x && pt.x <= f.x + f.w && pt.y >= f.y && pt.y <= f.y + f.h);
  const onSubject = (pt) => within(pt, card.imageFrame?.subject);
  const onLetters = (pt) => Boolean(card.letterFrame) && !card.editing && within(pt, card.letterArea) && !onSubject(pt);
  const setTypo = (patch) => { slot.typo = { ...slot.typo, ...patch }; renderCardSoon(slot.id); };
  let letterPan = null;
  let moved = 0;
  // 조각 칠하기: 누르거나 문지른 자리의 조각을 고른 색으로. 이미 그 색인 조각에서 시작하면 원래 색으로 되돌림
  const onPaint = (pt) => Boolean(card.painting) && !card.editing && within(pt, card.letterArea);
  let brush = null;
  const paintAt = (pt) => {
    const f = card.letterFrame;
    const img = slot.lettering;
    if (!f || !img) return;
    let [u, v] = [(pt.x - f.x) / f.w, (pt.y - f.y) / f.h];
    if (slot.typo.split) { // 옮긴 글자는 처음 자리로 되돌려 찾음
      const on = hitLetter(slot.typo.split, u, (pt.y - f.y) / f.w, 8 * (canvas.width / canvas.clientWidth) / f.w);
      if (!on) return;
      [u, v] = [on.x, (on.y * f.w) / f.h];
    }
    const hit = pickPiece(img, u, v, 8 * (canvas.width / canvas.clientWidth) * (img.naturalWidth / f.w));
    if (!hit) return;
    brush.tone ??= hit.tone; // 글자를 문지르다 테두리·그림자까지 칠하지 않게, 처음 누른 것과 원래 색이 같은 조각만
    if (hit.tone !== brush.tone) return;
    const { spot } = hit;
    const now = slot.typo.paint.find((x) => x[0] === spot)?.[1];
    brush.erase ??= now === brush.color;
    if (now === (brush.erase ? undefined : brush.color)) return;
    const rest = slot.typo.paint.filter((x) => x[0] !== spot);
    setTypo({ paint: brush.erase ? rest : [...rest, [spot, brush.color]] });
  };
  const brushTo = (pt) => {
    // 빨리 문질러도 건너뛰지 않게 사이를 채움
    const step = 10 * (canvas.width / canvas.clientWidth);
    const n = Math.max(1, Math.ceil(Math.hypot(pt.x - brush.at.x, pt.y - brush.at.y) / step));
    for (let i = 1; i <= n; i++) paintAt({ x: brush.at.x + ((pt.x - brush.at.x) * i) / n, y: brush.at.y + ((pt.y - brush.at.y) * i) / n });
    brush.at = pt;
  };
  canvas.addEventListener('click', (e) => {
    if (card.adjusting || card.painting || moved > 4) return;
    const box = hitText(toCanvas(e));
    if (!box || onSubject(toCanvas(e))) return;
    if (box.field === 'schedule') openScheduleEditor(slot);
    else startEdit(box.field);
  });
  const setZoom = (zoom) => {
    const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
    slot.focus = { ...slot.focus, zoom: Math.round(z * 100) / 100 };
    renderCardSoon(slot.id);
  };
  const pointers = new Map();
  let pan = null;
  let pinch = null;
  const startPan = (pt) => { pan = { start: pt, focus: { ...slot.focus }, frame: { ...card.imageFrame } }; };
  const pinchDistance = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  canvas.addEventListener('pointerdown', (e) => {
    moved = 0;
    if (e.button <= 0 && !brush && !pointers.size && onPaint(toCanvas(e))) {
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch { /* 캡처가 안 되는 환경에선 그대로 진행 */ }
      brush = { id: e.pointerId, at: toCanvas(e), color: card.typo.paintColor.value.toLowerCase(), erase: null };
      paintAt(brush.at);
      return;
    }
    if (brush) return;
    if (e.pointerType !== 'mouse' && !card.adjusting) return;
    if (e.button > 0) return;
    const pt = toCanvas(e);
    const letters = onLetters(pt) && !pointers.size;
    if (!card.adjusting && !letters && !onSubject(pt) && hitText(pt)) return; // 글자 위에서는 이동 대신 수정
    if (!letters && !inFrame(pt) && !pointers.size) return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* 캡처가 안 되는 환경에선 그대로 진행 */ }
    pointers.set(e.pointerId, pt);
    if (pointers.size === 2) {
      pan = null;
      letterPan = null;
      pinch = { dist: pinchDistance(), zoom: slot.focus.zoom ?? 1 };
    } else if (letters) {
      letterPan = { start: pt, dx: slot.typo.dx, dy: slot.typo.dy };
    } else if (pointers.size === 1) {
      startPan(pt);
    }
    root.classList.add('panning');
  });
  canvas.addEventListener('pointermove', (e) => {
    const pt = toCanvas(e);
    if (brush) {
      if (brush.id === e.pointerId) brushTo(pt);
      return;
    }
    if (!pointers.has(e.pointerId)) {
      if (e.pointerType === 'mouse') canvas.style.cursor = onPaint(pt) ? 'crosshair' : onLetters(pt) ? 'move' : hitText(pt) && !onSubject(pt) ? 'text' : inFrame(pt) ? 'grab' : '';
      return;
    }
    pointers.set(e.pointerId, pt);
    if (letterPan && pointers.size === 1) {
      const [mx, my] = [pt.x - letterPan.start.x, pt.y - letterPan.start.y];
      moved = Math.max(moved, Math.hypot(mx, my) * (canvas.clientWidth / canvas.width));
      if (moved > 4) setTypo({ dx: Math.min(1, Math.max(-1, letterPan.dx + mx / canvas.width)), dy: Math.min(1, Math.max(-1, letterPan.dy + my / canvas.height)) });
      return;
    }
    if (pinch && pointers.size >= 2) {
      const dist = pinchDistance();
      if (pinch.dist > 0) setZoom(pinch.zoom * (dist / pinch.dist));
      return;
    }
    if (!pan) return;
    moved = Math.max(moved, Math.hypot(pt.x - pan.start.x, pt.y - pan.start.y) * (canvas.clientWidth / canvas.width));
    const f = pan.frame;
    slot.focus = {
      ...slot.focus,
      x: Math.abs(f.overflowX) > 1 ? clamp01(pan.focus.x - (pt.x - pan.start.x) / f.overflowX) : pan.focus.x,
      y: Math.abs(f.overflowY) > 1 ? clamp01(pan.focus.y - (pt.y - pan.start.y) / f.overflowY) : pan.focus.y,
    };
    renderCardSoon(slot.id);
  });
  const endPointer = (e) => {
    if (brush?.id === e.pointerId) { brush = null; changed(); return; }
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 1) {
      // 두 손가락 중 하나를 떼면 남은 손가락으로 이어서 이동 (최신 크기 기준)
      requestAnimationFrame(() => { if (pointers.size === 1) startPan([...pointers.values()][0]); });
    }
    if (!pointers.size) {
      if (letterPan && moved > 4) changed();
      letterPan = null;
      pan = null;
      root.classList.remove('panning');
    }
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return; // 지나가며 스크롤할 때 그림 크기가 바뀌지 않게
    if (onLetters(toCanvas(e))) {
      e.preventDefault();
      setTypo({ size: Math.min(1.8, Math.max(0.4, slot.typo.size * Math.exp(-e.deltaY * 0.001))) });
      return;
    }
    if (!inFrame(toCanvas(e))) return;
    e.preventDefault();
    setZoom((slot.focus.zoom ?? 1) * Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });
  canvas.addEventListener('dblclick', (e) => {
    if (!inFrame(toCanvas(e))) return;
    slot.focus = CENTER();
    renderCardSoon(slot.id);
  });
  card.zoomInput.addEventListener('input', () => setZoom(Number(card.zoomInput.value) / 100));
  card.adjust.addEventListener('click', () => {
    card.adjusting = !card.adjusting;
    updateCard(card, slideOf());
  });

  // 드래그 앤 드롭 (PC)
  let dragDepth = 0;
  const canDrop = () => { const sl = slideOf(); return sl && canHoldImage(sl) && slot.status !== 'loading'; };
  root.addEventListener('dragenter', (e) => {
    if (!hasFiles(e) || !canDrop()) return;
    e.preventDefault();
    dragDepth += 1;
    root.classList.add('dragover');
  });
  root.addEventListener('dragover', (e) => {
    if (!hasFiles(e) || !canDrop()) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  root.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) root.classList.remove('dragover');
  });
  root.addEventListener('drop', (e) => {
    dragDepth = 0;
    root.classList.remove('dragover');
    if (!canDrop()) return;
    e.preventDefault();
    const file = [...(e.dataTransfer?.files ?? [])].find((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
    if (file) setUploadedImage(slot, file);
    else notify('이미지 파일만 넣을 수 있습니다.', 'error');
  });
  card.regen.addEventListener('click', () => {
    const slide = slides().find((s) => s.slot === slot || s.slot.id === slot.id);
    if (!slide) return;
    if (!hasContent(slide)) return notify('먼저 이 장의 텍스트를 입력하세요.', 'error');
    if (isUploaded(slide) && !confirm('직접 넣은 사진을 AI 이미지로 바꿀까요? (비용이 발생합니다)')) return;
    generate([slide], { redraw: true });
  });
  card.save.addEventListener('click', async () => {
    const list = slides();
    const i = list.findIndex((s) => s.slot.id === slot.id);
    downloadBlob(await canvasBlob(card.canvas), fileName(await fileStem(), i));
  });
  return card;
}

export let renderQueued = false;
export function scheduleRender() {
  touched();
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; renderNow(); });
}

/** exporting: 내보낼 그림으로 (화면 안내 문구 없이) */
export function renderNow(exporting = false) {
  const list = syncCards();
  const { width, height } = currentSize();
  const fonts = currentFonts();
  for (const slide of list) {
    const card = cards.get(slide.slot.id);
    drawCard(card, slide, width, height, fonts, exporting);
    updateCard(card, slide);
  }
  updateActions();
  // 아직 내려받지 않은 글자가 있으면 불러온 뒤 다시 그립니다.
  prepareFonts().then((loaded) => { if (loaded) scheduleRender(); });
}

export function drawCard(card, slide, width, height, fonts, exporting = false) {
  const result = renderSlide(card.canvas, slide, {
    exporting,
    width, height, logo: state.logo, bodyImages: usesImage(slide), fonts, hideField: card.editing,
    beforeText: (ctx) => drawStickers(ctx, slide.slot.stickers, ctx.canvas.width, ctx.canvas.height, null, 'back'),
    align: state.settings.align,
    colors: effectiveColors(),
  });
  // 글자 앞 스티커는 다 그린 뒤 위에 (글자 뒤 스티커는 renderSlide 의 beforeText 에서)
  drawStickers(card.canvas.getContext('2d'), slide.slot.stickers, card.canvas.width, card.canvas.height, null, 'front');
  card.textBoxes = result.textBoxes ?? [];
  slide.slot.overflow = result.overflow;
  card.uncut = Boolean(result.uncut);
  card.letterFrame = result.letterFrame ?? null;
  card.letterArea = result.letterArea ?? card.letterFrame;
  placeLetterBox(card, slide.slot);
  if (!exporting && card.letters?.fixing && card.letterFrame && slide.slot.typo.split) drawGroups(card.canvas.getContext('2d'), slide.slot.lettering, slide.slot.typo.split, card.letterFrame);
  card.imageFrame = slide.slot.image && usesImage(slide) ? result.imageFrame : null;
}

/**
 * 썸네일·CTA 카드: 원문 구성이 준 문구 후보를 상단 드롭다운에서 골라 바꿔 끼우기.
 * 닫혀 있을 때는 "후보 1"처럼 짧게, 펼치면 "썸네일 후보"·"문구 후보" 아래에 전체 문장(지금 쓰는 것에 ✓)
 */
function renderTitleAlts(card, slide) {
  // 도서소개형 CTA 에서도 문구는 같은 자리(state.cta)를 씀
  const [field, listKey, name] = slide.kind === 'cta' ? ['cta', 'ctaAlts', '문구 후보'] : ['title', 'titleAlts', '썸네일 후보'];
  const alts = slide.kind === 'body' ? [] : state[listKey] ?? [];
  const sel = card.titleSel;
  sel.hidden = alts.length < 2;
  if (alts.length < 2) return;
  const key = JSON.stringify([alts, state[field]]);
  if (card.titleAltsKey === key) return;
  card.titleAltsKey = key;
  const cur = alts.indexOf(state[field]);
  const full = (k) => `${k === cur ? '✓ ' : ''}${alts[k].replace(/\n/g, ' ')}`;
  sel.replaceChildren(new Option(name, '', false, cur < 0), ...alts.map((t, k) => new Option(full(k), String(k), false, k === cur)));
  sel.options[0].disabled = true;
  const shorten = () => { if (sel.selectedIndex > 0) sel.options[sel.selectedIndex].text = `후보 ${sel.selectedIndex}`; };
  const expand = () => { alts.forEach((_, k) => { sel.options[k + 1].text = full(k); }); };
  shorten();
  if (!sel.dataset.wired) {
    sel.dataset.wired = '1';
    sel.setAttribute('aria-label', name);
    // 펼칠 때만 전체 문장으로, 닫히면 다시 "후보 N"
    sel.addEventListener('mousedown', () => card.titleExpand?.());
    sel.addEventListener('keydown', () => card.titleExpand?.());
    sel.addEventListener('blur', () => card.titleShorten?.());
    sel.addEventListener('change', () => {
      const t = (state[listKey] ?? [])[Number(sel.value)];
      if (t != null) { state[field] = t; changed(); }
      card.titleShorten?.();
    });
  }
  card.titleExpand = expand;
  card.titleShorten = shorten;
}

/** 사진 위치를 끄는 동안에는 그 카드만 다시 그림 */
export const cardRenderQueue = new Set();
export function renderCardSoon(slotId) {
  if (cardRenderQueue.has(slotId)) return;
  cardRenderQueue.add(slotId);
  requestAnimationFrame(() => {
    cardRenderQueue.delete(slotId);
    const slide = slides().find((sl) => sl.slot.id === slotId);
    const card = cards.get(slotId);
    if (!slide || !card) return;
    const { width, height } = currentSize();
    drawCard(card, slide, width, height, currentFonts());
    updateCard(card, slide);
  });
}

/** 현재 입력된 글자를 선택된 폰트·굵기로 미리 불러옵니다. */
export async function prepareFonts() {
  const { title, body } = currentFonts();
  const digits = '0123456789/';
  const itemText = state.bodies.map((b) => b.item.name + b.item.meta).join('');
  const curText = state.bodies.some((b) => b.layout.startsWith('cur')) ? `${itemText}${state.bodies.map((b) => (b.layout === 'curList' ? b.text : '')).join('')}${digits}…${Object.values(CUR_PLACEHOLDERS).join('')}` : '';
  const titleText = curText + state.title + state.cta + BRAND.name + PLACEHOLDERS.title + PLACEHOLDERS.cta;
  const scheduleText = state.bodies
    .map((b) => b.schedule.rows.map((r) => r.label + r.value).join('') + b.schedule.captions)
    .join('');
  const bodyText = state.bodies.map((b) => b.text).join('') + (state.ctaAccount ?? '') + (state.cover.subtitle ?? '') + scheduleText + curText + digits + '*'
    + PLACEHOLDERS.body + PLACEHOLDERS.image;
  const results = await Promise.all([
    loadGlyphs(title, [title.weights.heavy, title.weights.bold], titleText),
    loadGlyphs(body, [body.weights.body, body.weights.bold, body.weights.heavy, 400], bodyText),
    ...(state.cover.layout === 'collage'
      ? COLLAGE_FONTS.map((f) => loadGlyphs(f, [f.weights.heavy], `가${state.title}${PLACEHOLDERS.title}`)) : []),
    loadGlyphs(CREDIT_FONT, [700], `ⓒ©${state.cover.credit ?? ''}${state.bodies.map((b) => b.credit ?? '').join('')}`),
  ]);
  return results.some(Boolean);
}

export function updateCard(card, slide) {
  const { slot } = slide;
  const isBody = slide.kind === 'body';
  const isCover = slide.kind === 'cover';
  card.label.textContent = isBody ? `#${slide.index}` : isCover ? '#1' : slide.label;
  const isCta = slide.kind === 'cta';
  card.layoutSel.hidden = !isBody && !isCover && !isCta;
  if ((isBody || isCover || isCta) && document.activeElement !== card.layoutSel) card.layoutSel.value = slide.layout;
  // 숨긴 썸네일 형식은 지금 그 형식인 카드에서만 메뉴에 보임
  if (isCover) for (const o of card.layoutSel.options) o.hidden = Boolean(COVER_LAYOUTS.find((l) => l.id === o.value)?.hidden) && o.value !== slide.layout;
  card.remove.hidden = !isBody;
  card.handle.classList.toggle('draggable', isBody && state.bodies.length > 1);
  if (isBody) card.remove.disabled = state.bodies.length <= 1;
  const creditable = isCover || (isBody && CREDIT_LAYOUTS.includes(slide.layout));
  card.creditRow.hidden = !creditable;
  card.subtitleRow.hidden = !isCover;
  if (isCover && document.activeElement !== card.subtitleInput) card.subtitleInput.value = state.cover.subtitle ?? '';
  renderTitleAlts(card, slide);
  card.logoRow.hidden = slide.kind !== 'cta';
  // 도서소개 CTA 는 로고 대신 표지 사진 → 로고 버튼 숨김 (계정 이름은 그대로)
  card.logoRow.classList.toggle('book', slide.layout === 'book');
  card.bookHint.hidden = !(slide.kind === 'cta' && slide.layout === 'book' && !slot.stickers?.length);
  card.ctaEmptyHint.hidden = !(slide.kind === 'cta' && !state.cta.trim());
  if (slide.kind === 'cta' && document.activeElement !== card.accountInput) card.accountInput.value = state.ctaAccount ?? '';
  card.logoClear.hidden = !state.logo;
  if (creditable && document.activeElement !== card.creditInput) card.creditInput.value = slot.credit ?? '';
  card.creditField.classList.toggle('no-mark', slot.creditMark === false);
  const limit = isBody ? layoutById(slide.layout).limit : null;
  card.counter.hidden = !limit;
  if (limit) {
    const len = [...plainText(slide.text)].length;
    card.counter.textContent = `${len} / ${limit}`;
    card.counter.classList.toggle('warn', len > Math.round(limit * 1.1));
  }
  positionEditor(card);
  positionStickerBox(card, slot);
  card.save.textContent = `${exportLabel()} 저장`;
  const imgLayout = isBody && slide.layout === 'image';
  card.shuffle.hidden = !(isCover && slide.layout === 'collage');
  card.photoColor.hidden = card.shuffle.hidden || isPixel(slot.image); // 픽셀아트는 늘 컬러
  if (isCover && document.activeElement !== card.photoColor) card.photoColor.value = slot.photoColor ? 'color' : '';
  card.imgTextPos.hidden = !imgLayout;
  card.imgTextStyle.hidden = !imgLayout;
  if (imgLayout) {
    if (document.activeElement !== card.imgTextPos) card.imgTextPos.value = slot.textPos ?? 'bottom';
    if (document.activeElement !== card.imgTextStyle) card.imgTextStyle.value = slot.textStyle ?? 'shadow';
  }
  card.itemFit.hidden = !(isBody && isItemLayout(slide.layout) && slot.image);
  if (!card.itemFit.hidden && document.activeElement !== card.itemFit) card.itemFit.value = slot.item.fit;
  const lettering = isCover && slide.layout === 'typo' && slot.letterStatus === 'loading';
  card.overlay.hidden = slot.status !== 'loading' && !lettering;
  card.overlay.textContent = lettering ? '글자 그리는 중…' : '생성 중…';
  const holdable = canHoldImage(slide);
  const loading = slot.status === 'loading';
  card.regen.hidden = !drawsImage(slide) || slide.kind === 'cta';
  card.regen.disabled = loading;
  card.regen.textContent = isUploaded(slide) ? 'AI로 바꾸기' : slot.image ? '다시 생성' : '이미지 생성';
  const uploaded = isUploaded(slide);
  card.upload.hidden = !holdable || uploaded;
  card.upload.classList.toggle('disabled', loading);
  card.fileInput.disabled = loading;
  card.find.hidden = !holdable;
  card.find.disabled = loading;
  card.clear.hidden = !holdable || !(uploaded || (isBody && isItemLayout(slide.layout) && slot.image));
  const base = toneBase();
  const isBase = Boolean(base && base.slot === slot);
  card.baseCheck.hidden = !canPickBase(slide);
  card.baseCheck.firstElementChild.checked = Boolean(slot.isBase);
  card.baseCheck.firstElementChild.disabled = state.busy;
  // 톤 기준 카드는 테두리에 이름표 (CSS 가 data-base 를 표시)
  const frame = card.canvas.parentElement; // 이름표는 사진 틀 옆에 붙음 (사진 윗선 기준)
  if (isBase) card.root.dataset.base = frame.dataset.base = base.manual ? '톤기준·직접' : '톤기준';
  else { delete card.root.dataset.base; delete frame.dataset.base; }
  card.clear.disabled = loading;
  const f = card.imageFrame;
  const canAdjust = Boolean(slot.image && f) && !loading;
  card.zoomRow.hidden = !canAdjust;
  if (canAdjust) {
    const pct = Math.round((slot.focus.zoom ?? 1) * 100);
    if (document.activeElement !== card.zoomInput) card.zoomInput.value = pct;
    card.zoomOut.textContent = `${pct}%`;
  }
  if (!canAdjust) card.adjusting = false;
  card.adjust.hidden = !canAdjust || !isTouchDevice();
  card.adjust.textContent = card.adjusting ? '완료' : '위치 조정';
  card.adjust.classList.toggle('active', card.adjusting);
  card.root.classList.toggle('adjusting', card.adjusting);
  card.canvas.title = canAdjust && !isTouchDevice() ? '끌어서 위치 · Ctrl+휠로 크기 조정 · 더블클릭하면 처음 상태로' : '';

  let msg = '';
  let cls = '';
  const upscaled = Boolean(slot.image && card.imageFrame && slide.layout !== 'emphasis'
    && (slot.focus.zoom ?? 1) > 1 && card.imageFrame.scale > UPSCALE_WARN);
  if (slot.status === 'error') { msg = `생성 실패: ${slot.error}`; cls = 'error'; }
  else if (upscaled) { msg = '사진을 원본보다 크게 확대해서 화질이 떨어질 수 있어요.'; cls = 'warn'; }
  else if (slot.overflow) {
    if (slide.kind === 'body' && slide.layout === 'schedule') msg = '내용이 많아 글자를 최소 크기까지 줄였습니다. 항목이나 줄 수를 줄여주세요.';
    else if (slide.kind === 'body' && slide.layout === 'emphasis') msg = '글이 길어 아래 여백을 넘었습니다. 200자 안팎이 보기 좋아요.';
    else if (slide.kind === 'body' && slide.layout === 'image') msg = '글이 길어 그림을 많이 가립니다. 80자 안팎이 보기 좋아요.';
    else if (isBody && slide.layout === 'curList') msg = '정리 장 제목이 길어요. 조금 줄여주세요.';
    else if (isBody && isItemLayout(slide.layout)) msg = '글이 길어 글자를 최소 크기까지 줄였습니다. 이름이나 이유를 줄이면 보기 좋아요.';
    else if (slide.kind === 'body') msg = '글이 길어 아래 여백을 넘었습니다. 문장을 조금 줄이면 보기 좋아요.';
    else if (isCover && slide.layout === 'collage') msg = '제목이 길어 조각이 작아졌습니다. 조금 줄여주세요.';
    else msg = '글이 길어 잘릴 수 있습니다.';
    cls = 'warn';
  }
  const typoMsg = updateTypoRow(card, slide);
  if (!msg && typoMsg) { msg = typoMsg; cls = slot.letterStatus === 'error' ? 'error' : 'warn'; }
  if (!msg && isBody && isItemLayout(slide.layout) && slide.item?.name?.trim() && !slide.text.trim()) { msg = '추천 이유가 비어 있어요. 원문에 설명이 없었다면 직접 적어주세요.'; cls = 'warn'; }
  if (!msg && card.uncut) { msg = '배경이 복잡해 주인공만 오리지 못했어요. 다시 생성하거나 배경이 없는 PNG를 넣어보세요.'; cls = 'warn'; }
  card.msg.hidden = !msg;
  card.msg.textContent = msg;
  card.msg.className = `msg ${cls}`;
  // 원문 대조에서 걸린 장 (원문으로 구성한 글만)
  const issues = liveIssues(slot.check, checkedText(slide));
  card.factRow.hidden = !issues.length;
  card.factRow.firstElementChild.textContent = `확인 필요: ${issueText(issues)}`;

  // 마지막 생성의 실제 비용 (직접 넣은 사진은 비용 없음)
  const u = slot.lastUsage;
  const showUsage = (Boolean(u) || isUploaded(slide)) && usesImage(slide) && slot.image;
  card.usage.hidden = !showUsage;
  if (showUsage && isUploaded(slide)) {
    card.usage.textContent = '직접 넣은 사진 · 비용 없음';
  } else if (showUsage) {
    const tokens = `출력 ${(u.outputTokens ?? 0).toLocaleString('ko-KR')}토큰`;
    card.usage.textContent = u.usd == null
      ? `실사용: 단가 정보 없음 · ${tokens}`
      : `실사용 ${formatUsd(u.usd)} (${formatKrw(u.usd)}) · ${u.quality}${u.reference ? ' · 기준 그림 참고' : ''} · ${tokens}`;
  }
}

/** 카드 위 입력칸을 캔버스 글자와 같은 위치·글꼴로 맞춤 */
export function positionEditor(card) {
  if (!card.editing) return;
  const box = card.textBoxes.find((b) => b.field === card.editing);
  if (!box || !card.canvas.clientWidth) return;
  const ds = card.canvas.clientWidth / card.canvas.width;
  const st = card.editor.style;
  st.left = `${box.x * ds}px`;
  st.width = `${box.w * ds}px`;
  st.font = `${box.weight} ${box.size * ds}px ${box.family}`;
  st.lineHeight = `${box.lineH * ds}px`;
  st.letterSpacing = `${box.tracking * box.size * ds}px`;
  st.color = box.color;
  st.textAlign = box.align;
  card.editor.placeholder = box.placeholder ?? '';
  st.height = 'auto';
  st.height = `${Math.max(card.editor.scrollHeight, box.lineH * ds)}px`;
  if (box.anchor === 'bottom') {
    st.top = '';
    st.bottom = `${(card.canvas.height - (box.y + box.h)) * ds}px`;
  } else {
    st.bottom = '';
    st.top = `${box.y * ds}px`;
  }
}

window.addEventListener('resize', () => cards.forEach((card) => positionEditor(card)));
