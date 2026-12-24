// 설정 서랍: API 키 · 모델/품질 · 사이즈 · 폰트 · 정렬 · 브랜드 컬러

import { BRAND, FONTS, MODEL_OPTIONS, SIZE_LIMIT, SIZE_PRESETS, IMAGE_STYLES, EXPORT_FORMATS } from './config.js?v=20261224164555';
import { qualityOptionsFor } from './pricing.js?v=20261224164555';
import { contrastText } from './render.js?v=20261224164555';
import { fontById, fontStack } from './fonts.js?v=20261224164555';
import { $, API_KEY_KEY, brandColor, clampSize, currentModel, isAutoColor, spotColor, state, store } from './app-state.js?v=20261224164555';
import { changed } from './app-ui.js?v=20261224164555';
import { scheduleRender } from './app-cards.js?v=20261224164555';
import { generate, pendingSlides, redrawAll, renderToneStrip } from './app-generate.js?v=20261224164555';
import { downloadZip } from './app-export.js?v=20261224164555';
import { initCaption, initCompose } from './app-compose.js?v=20261224164555';

// ── 이미지 톤 메뉴 (이미지 생성 버튼 옆) ──

const REF_STRENGTHS = [
  { id: 'strong', label: '강', note: '기준 그림을 함께 보내 최대한 똑같이 그립니다. 장당 비용이 약간 늘고 배경이 반복되기 쉬워요.' },
  { id: 'medium', label: '중 (추천)', note: '그림체와 기준 색감만 맞추고 장면은 다르게 그립니다.' },
  { id: 'weak', label: '약', note: '그림체만 맞춥니다.' },
];

function toggleTone(open = $('tonePanel').hidden) {
  const panel = $('tonePanel');
  panel.hidden = !open;
  $('toneToggle').setAttribute('aria-expanded', String(open));
  if (!open) return;
  // 버튼 왼쪽에 맞추되, 화면 오른쪽을 넘으면 당김
  panel.style.left = '0px';
  const over = panel.getBoundingClientRect().right - (document.documentElement.clientWidth - 12);
  if (over > 0) panel.style.left = `${-over}px`;
}

function initToneMenu() {
  const radios = (name, list) => list.map((o) => `<label><input type="radio" name="${name}" value="${o.id}"><span>${o.label}</span></label>`).join('');
  $('imageStyle').innerHTML = radios('imageStyle', IMAGE_STYLES);
  $('refStrength').innerHTML = radios('refStrength', REF_STRENGTHS);
  const sync = () => {
    const style = IMAGE_STYLES.find((st) => st.id === state.settings.imageStyle) ?? IMAGE_STYLES[0];
    const strength = REF_STRENGTHS.find((r) => r.id === state.settings.refStrength) ?? REF_STRENGTHS[1];
    $('imageStyle').querySelector(`[value="${style.id}"]`).checked = true;
    $('refStrength').querySelector(`[value="${strength.id}"]`).checked = true;
    $('toneName').textContent = `톤: ${style.label}`;
    // 흑백 하프톤(mono)일 때만 포인트 색 고르기를 보임. 고른 값은 다른 그림체로 바꿔도 기억
    $('spotRow').hidden = !style.mono;
    const custom = Boolean(state.settings.spotColor);
    $('spotRow').querySelector(`[value="${custom ? 'custom' : 'follow'}"]`).checked = true;
    $('spotColor').value = spotColor();
    $('spotColor').disabled = !custom;
    $('refNote').textContent = strength.note;
  };
  sync();
  $('imageStyle').addEventListener('change', (e) => { state.settings.imageStyle = e.target.value; sync(); changed(); });
  $('spotRow').addEventListener('change', (e) => {
    if (e.target.name === 'spotMode') state.settings.spotColor = e.target.value === 'custom' ? $('spotColor').value : '';
    sync();
    changed();
  });
  $('spotColor').addEventListener('input', (e) => { state.settings.spotColor = e.target.value; changed(); });
  $('refStrength').addEventListener('change', (e) => {
    state.settings.refStrength = e.target.value;
    state.settings.coverReference = e.target.value !== 'weak';
    sync();
    changed();
    renderToneStrip();
  });
  $('toneToggle').addEventListener('click', () => toggleTone());
  document.addEventListener('pointerdown', (e) => {
    if (!$('tonePanel').hidden && !e.target.closest('#toneMenu')) toggleTone(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || $('tonePanel').hidden) return;
    toggleTone(false);
    $('toneToggle').focus();
  });
}

// ── 에디터 ─────────────────────────────────────

export function initEditor() {

  const presetSel = $('sizePreset');
  presetSel.innerHTML = SIZE_PRESETS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('');
  presetSel.value = state.sizePreset;
  $('customW').value = state.customW;
  $('customH').value = state.customH;
  $('customW').min = $('customH').min = SIZE_LIMIT.min;
  $('customW').max = $('customH').max = SIZE_LIMIT.max;
  $('customSize').hidden = state.sizePreset !== 'custom';

  $('exportFormat').innerHTML = EXPORT_FORMATS.map((f) => `<option value="${f.id}">${f.label}</option>`).join('');
  $('exportFormat').value = state.settings.exportFormat ?? EXPORT_FORMATS[0].id;
  $('exportFormat').addEventListener('change', () => { state.settings.exportFormat = $('exportFormat').value; changed(); });
  presetSel.addEventListener('change', () => {
    state.sizePreset = presetSel.value;
    $('customSize').hidden = state.sizePreset !== 'custom';
    changed();
  });
  for (const id of ['customW', 'customH']) {
    $(id).addEventListener('input', () => { state[id] = $(id).value; changed(); });
    $(id).addEventListener('change', () => { $(id).value = clampSize($(id).value); });
  }

  initFontPickers();
  initBrandColors();

  $('settingsToggle').addEventListener('click', () => toggleSettings());
  $('settingsClose').addEventListener('click', () => toggleSettings(false));
  // 설정 창 바깥을 누르거나 Esc 를 누르면 닫힘
  document.addEventListener('pointerdown', (e) => {
    if ($('settingsDrawer').hidden) return;
    if (e.target.closest('#settingsDrawer, #settingsToggle')) return;
    toggleSettings(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('settingsDrawer').hidden) toggleSettings(false);
  });
  initCompose();
  initCaption();
  $('scheduleDone').addEventListener('click', () => $('scheduleDialog').close());
  $('scheduleDialog').addEventListener('close', () => scheduleRender());

  // 설정
  $('apiKey').value = state.apiKey;
  $('apiKey').addEventListener('input', () => {
    state.apiKey = $('apiKey').value.trim();
    if (state.apiKey) store.set(API_KEY_KEY, state.apiKey);
    else store.del(API_KEY_KEY);
    updateKeyState();
  });
  $('clearKey').addEventListener('click', () => {
    state.apiKey = '';
    $('apiKey').value = '';
    store.del(API_KEY_KEY);
    updateKeyState();
  });
  // 모델: 목록에서 선택, 목록에 없는 모델은 '직접 입력'
  const CUSTOM = '__custom__';
  const modelSel = $('modelSelect');
  const modelInput = $('model');
  modelSel.innerHTML = MODEL_OPTIONS.map((m) => `<option value="${m.id}">${m.label}</option>`).join('')
    + `<option value="${CUSTOM}">직접 입력…</option>`;
  const known = MODEL_OPTIONS.some((m) => m.id === state.settings.model);
  modelSel.value = known ? state.settings.model : CUSTOM;
  modelInput.value = known ? '' : state.settings.model;
  modelInput.hidden = known;
  const applyModel = (id) => {
    state.settings.model = id;
    refreshQualityOptions();
    changed();
  };
  modelSel.addEventListener('change', () => {
    const custom = modelSel.value === CUSTOM;
    modelInput.hidden = !custom;
    if (custom) {
      modelInput.focus();
      applyModel(modelInput.value.trim());
    } else applyModel(modelSel.value);
  });
  modelInput.addEventListener('input', () => applyModel(modelInput.value.trim()));
  refreshQualityOptions();
  $('quality').addEventListener('change', () => {
    state.settings.quality = $('quality').value;
    updateQualityNote();
    changed();
  });
  $('coverHigh').checked = state.settings.coverHigh;
  $('coverHigh').addEventListener('change', () => { state.settings.coverHigh = $('coverHigh').checked; changed(); });
  initToneMenu();
  $('bodyImages').checked = state.settings.bodyImages;
  $('bodyImages').addEventListener('change', () => { state.settings.bodyImages = $('bodyImages').checked; changed(); });
  if (!state.apiKey) toggleSettings(true);
  updateKeyState();

  $('generate').addEventListener('click', () => generate(pendingSlides()));
  $('redrawAll').addEventListener('click', redrawAll);
  $('downloadZip').addEventListener('click', downloadZip);
}

/** 모델에 맞는 품질 목록으로 바꾸고, 지원하지 않는 값이면 medium 으로 */
export function refreshQualityOptions() {
  const sel = $('quality');
  const options = qualityOptionsFor(currentModel());
  sel.innerHTML = options
    .map((q) => `<option value="${q}">${HEAVY_QUALITIES.includes(q) ? `${q} (토큰 사용량 높음)` : q}</option>`)
    .join('');
  if (!options.includes(state.settings.quality)) {
    state.settings.quality = options.includes('medium') ? 'medium' : options[0];
  }
  sel.value = state.settings.quality;
  updateQualityNote();
}

export const HEAVY_QUALITIES = ['xhigh', 'max'];

export function updateQualityNote() {
  $('qualityNote').hidden = !HEAVY_QUALITIES.includes(state.settings.quality);
}

export function initFontPickers() {
  const pickers = [
    { el: $('titleFont'), key: 'titleFont', allowTitleOnly: true },
    { el: $('bodyFont'), key: 'bodyFont', allowTitleOnly: false },
  ];
  for (const { el, key, allowTitleOnly } of pickers) {
    const groups = new Map();
    for (const f of FONTS) {
      if (f.titleOnly && !allowTitleOnly) continue;
      if (!groups.has(f.group)) groups.set(f.group, []);
      groups.get(f.group).push(f);
    }
    el.innerHTML = [...groups].map(([group, list]) =>
      `<optgroup label="${group}">${list.map((f) => `<option value="${f.id}">${f.label}</option>`).join('')}</optgroup>`,
    ).join('');
    // 저장된 값이 목록에 없으면 기본값으로
    const valid = [...el.options].some((o) => o.value === state.settings[key]);
    if (!valid) state.settings[key] = el.options[0]?.value;
    el.value = state.settings[key];
    el.addEventListener('change', () => {
      state.settings[key] = el.value;
      updateFontSample();
      changed();
    });
  }
  updateFontSample();

  // 정렬 (제목 / 본문 / CTA)
  for (const seg of document.querySelectorAll('#alignRows .seg')) {
    seg.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-align]');
      if (!btn) return;
      state.settings.align = { ...state.settings.align, [seg.dataset.key]: btn.dataset.align };
      updateAlignButtons();
      updateFontSample();
      changed();
    });
  }
  updateAlignButtons();
}

export function initBrandColors() {
  const box = $('brandColors');
  // 색 칸을 누르면 색상 선택기가 열림 (스포이드·RGB 입력 포함)
  box.innerHTML = BRAND.editableColors.map(({ key, label, hint }) => `
    <label class="color-item" data-key="${key}" title="${hint ?? label}">
      <input type="color" aria-label="${label} 색">
      <span class="color-label">${label}<small class="color-hex"></small></span>
    </label>`).join('');
  const setColor = (key, value) => {
    const color = value.toUpperCase();
    if (color === BRAND.colors[key].toUpperCase()) delete state.settings.colors[key];
    else state.settings.colors = { ...state.settings.colors, [key]: color };
    syncBrandColors();
    changed();
  };
  for (const item of box.querySelectorAll('.color-item')) {
    const { key } = item.dataset;
    item.querySelector('input[type="color"]').addEventListener('input', (e) => setColor(key, e.target.value));
  }
  $('resetColors').addEventListener('click', () => {
    state.settings.colors = {};
    syncBrandColors();
    changed();
  });
  syncBrandColors();
}

export function syncBrandColors() {
  for (const item of $('brandColors').querySelectorAll('.color-item')) {
    const value = brandColor(item.dataset.key).toUpperCase();
    item.querySelector('input[type="color"]').value = value.toLowerCase();
    item.querySelector('.color-hex').textContent = isAutoColor(item.dataset.key) ? `${value} · 자동` : value;
  }
  $('resetColors').hidden = !Object.keys(state.settings.colors).length;
  document.documentElement.style.setProperty('--mark', brandColor('mark'));
  document.documentElement.style.setProperty('--mark-text', contrastText(brandColor('mark')));
}

export function updateAlignButtons() {
  for (const seg of document.querySelectorAll('#alignRows .seg')) {
    const current = state.settings.align[seg.dataset.key];
    for (const btn of seg.querySelectorAll('button')) {
      const on = btn.dataset.align === current;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-checked', String(on));
    }
  }
}

export function updateFontSample() {
  const title = fontById(state.settings.titleFont);
  const body = fontById(state.settings.bodyFont);
  const sample = $('fontSample');
  sample.querySelector('strong').style.fontFamily = fontStack(title);
  sample.querySelector('strong').style.fontWeight = title.weights.heavy;
  sample.querySelector('span').style.fontFamily = fontStack(body);
  sample.querySelector('span').style.fontWeight = body.weights.body;
  sample.querySelector('strong').style.textAlign = state.settings.align.title;
  sample.querySelector('span').style.textAlign = state.settings.align.body;
}

// ── 장 관리 (카드 도구 막대에서 사용) ─────────────

export function toggleSettings(force) {
  const drawer = $('settingsDrawer');
  const open = force ?? drawer.hidden;
  drawer.hidden = !open;
  $('settingsToggle').setAttribute('aria-expanded', String(open));
  $('settingsToggle').classList.toggle('active', open);
}

/** 키가 없으면 톱니바퀴에 빨간 점 */
export function updateKeyState() {
  $('keyState').hidden = Boolean(state.apiKey);
  $('settingsToggle').setAttribute('aria-label', state.apiKey ? '설정' : '설정 (OpenAI 키 필요)');
}
