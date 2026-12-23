// 상태 · 저장 · 장 목록 · 색/톤 계산 (다른 모듈이 공통으로 쓰는 값)

import { isPixel } from './pixel.js?v=20261223154331';
import {
  BRAND,
  DEFAULT_BODY_COUNT,
  IMAGE_DEFAULTS,
  SCHEDULE_DEFAULTS,
  SIZE_LIMIT,
  RETIRED_SIZES,
  SIZE_PRESETS,
  SLIDE_LAYOUTS, COVER_LAYOUTS,
} from './config.js?v=20261223154331';
import { contrastText } from './render.js?v=20261223154331';
import { normalizeTypo, pickedStyle } from './lettering.js?v=20261223154331';
import { readOrigin } from './compose.js?v=20261223154331';
import { readIssues } from './fact-check.js?v=20261223154331';
import { fontById } from './fonts.js?v=20261223154331';

export const $ = (id) => document.getElementById(id);
export const DRAFT_KEY = 'cardnews.draft.v1';
export const API_KEY_KEY = 'cardnews.apiKey';

// localStorage 는 막혀 있을 수 있으므로 항상 try/catch
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 무시 */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* 무시 */ } },
};

export let uid = 0;
export const DEFAULT_ALIGN = { title: 'left', body: 'left', cta: 'center', credit: 'left' };
export const ALIGNS = ['left', 'center', 'right'];
export const makeSlot = (id) => ({
  id, image: null, source: null, check: [], isBase: false, aiAt: 0, stickers: [], focus: { x: 0.5, y: 0.5, zoom: 1 }, status: 'idle', error: '', overflow: false, lastUsage: null,
});
export const CENTER = () => ({ x: 0.5, y: 0.5, zoom: 1 });
export const UPSCALE_WARN = 1.6; // 원본 1픽셀이 이보다 크게 늘어나면 화질 경고
export const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const isTouchDevice = () => window.matchMedia?.('(pointer: coarse)').matches;
export const layoutById = (id) => SLIDE_LAYOUTS.find((l) => l.id === id) ?? SLIDE_LAYOUTS[0];
export const normalizeSchedule = (sc) => ({
  bandColor: sc?.bandColor || SCHEDULE_DEFAULTS.bandColor,
  captionColor: sc?.captionColor || SCHEDULE_DEFAULTS.captionColor,
  captions: sc?.captions ?? '',
  rows: (sc?.rows ?? []).map((r) => ({ label: r.label ?? '', value: r.value ?? '' })),
});
/** 큐레이션 항목: 이름 · 짧은 정보 · 사진 놓는 방법 (추천 이유는 본문 text 를 그대로 씀) */
export const normalizeItem = (it) => ({
  name: typeof it?.name === 'string' ? it.name : '',
  meta: typeof it?.meta === 'string' ? it.meta : '',
  fit: ['cover', 'contain'].includes(it?.fit) ? it.fit : 'auto',
});
export const isItemLayout = (id) => Boolean(layoutById(id).item);
/** 이 세트의 큐레이션 모양: 항목 장이 쓰는 것, 없으면 마지막에 고른 것 */
export const curationStyle = () => state.bodies.find((b) => isItemLayout(b.layout))?.layout
  ?? (isItemLayout(state.settings.curStyle) ? state.settings.curStyle : 'curC');
export const makeBody = (text = '', layout = SLIDE_LAYOUTS[0].id, schedule = null, credit = '', item = null) => ({
  ...makeSlot(`body-${++uid}`), text, layout: layoutById(layout).id, schedule: normalizeSchedule(schedule), item: normalizeItem(item), credit,
  textPos: 'bottom', textStyle: 'shadow', creditMark: true,
});
/** 출처 표기를 넣을 수 있는 형식 */
export const CREDIT_LAYOUTS = ['basic', 'emphasis', 'image', 'curA', 'curB', 'curC'];
export const MAX_SCHEDULE_ROWS = 10;
export const COLOR_SWATCHES = ['#D9583B', '#E83000', '#028BCC', '#1D1D1F'];

export const state = {
  title: '',
  cta: BRAND.defaultCta,
  ctaAccount: '',
  ctaLayout: 'logo',
  titleAlts: [],   // 원문 구성이 준 타이틀 후보 (썸네일 카드에서 바꿔 끼우기)
  ctaAlts: [],     // 원문 구성이 준 마지막 장 문구 후보 (CTA 카드에서 바꿔 끼우기)
  fileKeys: {},    // 타이틀 → 파일 이름용 핵심어 (원문 구성 또는 저장할 때 AI가 뽑음)
  bodies: [],
  cover: { ...makeSlot('cover'), layout: COVER_LAYOUTS[0].id, seed: 0, photoColor: false, credit: '', creditMark: true, subtitle: '', typo: normalizeTypo(null), lettering: null, letterStatus: 'idle', letterError: '' },
  ctaSlot: makeSlot('cta'),
  sizePreset: SIZE_PRESETS[0].id,
  customW: 1080,
  customH: 1350,
  settings: { ...IMAGE_DEFAULTS, titleFont: BRAND.titleFont, bodyFont: BRAND.bodyFont, align: { ...DEFAULT_ALIGN }, colors: {} },
  apiKey: '',
  logo: null,
  busy: false,
  caption: '',
  captionCheck: [], // 원문 대조에서 걸린 항목 (장마다는 slot.check)
  hashtags: '',
  origin: null,     // 원고 기록: 원문 + AI 기초본 (compose.js makeOrigin)
};

// ── 저장 / 복원 ─────────────────────────────────

export function loadDraft() {
  let draft = null;
  try { draft = JSON.parse(store.get(DRAFT_KEY) || 'null'); } catch { draft = null; }
  if (draft) {
    state.title = draft.title ?? '';
    state.cta = draft.cta ?? state.cta;
    state.ctaAccount = draft.ctaAccount ?? '';
    state.ctaLayout = draft.ctaLayout === 'book' ? 'book' : 'logo';
    state.titleAlts = Array.isArray(draft.titleAlts) ? draft.titleAlts.filter((t) => typeof t === 'string') : [];
    state.ctaAlts = Array.isArray(draft.ctaAlts) ? draft.ctaAlts.filter((t) => typeof t === 'string') : [];
    state.fileKeys = draft.fileKeys && typeof draft.fileKeys === 'object' ? draft.fileKeys : {};
    // 예전 저장 형식(문자열 배열)도 읽을 수 있게
    state.bodies = (draft.bodies ?? []).map((b) => (typeof b === 'string' ? makeBody(b) : Object.assign(makeBody(b.text ?? '', b.layout, b.schedule, b.credit ?? '', b.item), {
      textPos: ['top', 'middle', 'bottom'].includes(b.textPos) ? b.textPos : 'bottom',
      textStyle: b.textStyle === 'band' ? 'band' : 'shadow',
      creditMark: b.creditMark !== false,
      check: readIssues(b.check),
    })));
    state.sizePreset = draft.sizePreset ?? state.sizePreset;
    state.customW = draft.customW ?? state.customW;
    state.customH = draft.customH ?? state.customH;
    const retired = RETIRED_SIZES[state.sizePreset];
    if (retired) Object.assign(state, { sizePreset: 'custom', customW: retired, customH: retired });
    Object.assign(state.settings, draft.settings ?? {});
    // 예전 '그림체까지 맞추기' 체크를 끈 설정은 참고 강도 '약'으로
    if (draft.settings && draft.settings.refStrength == null) state.settings.refStrength = draft.settings.coverReference === false ? 'weak' : 'medium';
    // 브랜드 컬러: 올바른 #RRGGBB 값만 남김
    const savedColors = state.settings.colors ?? {};
    state.settings.colors = Object.fromEntries(Object.entries(savedColors)
      .filter(([k, v]) => k in BRAND.colors && /^#[0-9a-f]{6}$/i.test(v)));
    if (!/^#[0-9a-f]{6}$/i.test(state.settings.spotColor ?? '')) state.settings.spotColor = '';
    const savedAlign = state.settings.align ?? {};
    state.settings.align = Object.fromEntries(Object.entries(DEFAULT_ALIGN)
      .map(([k, v]) => [k, ALIGNS.includes(savedAlign[k]) ? savedAlign[k] : v]));
    state.caption = draft.caption ?? '';
    state.hashtags = draft.hashtags ?? '';
    state.origin = readOrigin(draft.origin);
    state.cover.layout = COVER_LAYOUTS.some((l) => l.id === draft.coverLayout) ? draft.coverLayout : COVER_LAYOUTS[0].id;
    state.cover.seed = Number.isInteger(draft.coverSeed) ? draft.coverSeed : 0; // 콜라주 조각 모양
    state.cover.photoColor = draft.coverPhotoColor === true; // 콜라주 사진을 원래 색으로
    state.cover.typo = normalizeTypo(draft.coverTypo); // 타이포그래피 썸네일 설정
    state.cover.credit = draft.coverCredit ?? '';
    state.cover.subtitle = typeof draft.coverSubtitle === 'string' ? draft.coverSubtitle : ''; // 썸네일 보조 문구 (제목 밑 작은 글씨)
    state.cover.creditMark = draft.coverCreditMark !== false;
    state.cover.check = readIssues(draft.coverCheck);
    state.ctaSlot.check = readIssues(draft.ctaCheck);
    state.captionCheck = readIssues(draft.captionCheck);
  }
  if (!state.bodies.length) {
    state.bodies = Array.from({ length: DEFAULT_BODY_COUNT }, () => makeBody());
  }
  state.apiKey = store.get(API_KEY_KEY) ?? '';
}

export let saveTimer;
/** 상태가 바뀔 수 있는 곳에서 부름 (되돌리기 기록용) */
export const touchListeners = new Set();
export const touched = () => touchListeners.forEach((fn) => fn());

/** 저장용 작성 내용 (글·형식·설정). 이미지 같은 큰 자료는 app-storage 가 따로 보관 */
export function draftData() {
  return {
    title: state.title,
    cta: state.cta,
    ctaAccount: state.ctaAccount,
    ctaLayout: state.ctaLayout,
    titleAlts: state.titleAlts,
    ctaAlts: state.ctaAlts,
    fileKeys: state.fileKeys,
    bodies: state.bodies.map((b) => ({
      text: b.text, layout: b.layout, schedule: b.schedule, credit: b.credit, creditMark: b.creditMark, textPos: b.textPos, textStyle: b.textStyle, check: b.check,
      ...(b.layout.startsWith('cur') || b.item.name || b.item.meta ? { item: b.item } : {}),
    })),
    sizePreset: state.sizePreset,
    customW: state.customW,
    customH: state.customH,
    settings: state.settings,
    caption: state.caption,
    hashtags: state.hashtags,
    coverLayout: state.cover.layout,
    coverSeed: state.cover.seed,
    coverPhotoColor: state.cover.photoColor,
    coverTypo: state.cover.typo,
    coverCredit: state.cover.credit,
    coverSubtitle: state.cover.subtitle,
    coverCreditMark: state.cover.creditMark,
    coverCheck: state.cover.check,
    ctaCheck: state.ctaSlot.check,
    captionCheck: state.captionCheck,
    origin: state.origin,
  };
}

export function saveDraft() {
  touched();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => store.set(DRAFT_KEY, JSON.stringify(draftData())), 300);
}

// ── 사이즈 / 슬라이드 목록 ─────────────────────

export const clampSize = (v) => Math.min(SIZE_LIMIT.max, Math.max(SIZE_LIMIT.min, Math.round(Number(v) || 1080)));

export function currentSize() {
  if (state.sizePreset === 'custom') {
    return { width: clampSize(state.customW), height: clampSize(state.customH) };
  }
  const preset = SIZE_PRESETS.find((p) => p.id === state.sizePreset) ?? SIZE_PRESETS[0];
  return { width: preset.w, height: preset.h };
}

export function slides() {
  const total = state.bodies.length + 2;
  // 큐레이션 항목끼리의 번호와 목차 (정리 장도 같은 목록을 씀)
  const itemBodies = state.bodies.filter((b) => isItemLayout(b.layout));
  const items = itemBodies.map((b) => ({ ...b.item, image: b.image, focus: b.focus }));
  const style = curationStyle();
  return [
    {
      kind: 'cover', slot: state.cover, label: '#1 썸네일', layout: state.cover.layout, seed: state.cover.seed, photoColor: state.cover.photoColor, credit: state.cover.credit, creditMark: state.cover.creditMark,
      title: state.title, subtitle: state.cover.subtitle, typo: state.cover.typo, lettering: state.cover.lettering, image: state.cover.image, focus: state.cover.focus,
    },
    ...state.bodies.map((b, i) => ({
      kind: 'body', slot: b, label: `#${i + 2} ${layoutById(b.layout).label}`, layout: b.layout,
      text: b.text, credit: b.credit, creditMark: b.creditMark, schedule: b.schedule, image: b.image, focus: b.focus, index: i + 2, total,
      textPos: b.textPos ?? 'bottom', textStyle: b.textStyle ?? 'shadow',
      ...(b.layout.startsWith('cur') ? { item: b.item, items, no: itemBodies.indexOf(b) + 1, style } : {}),
    })),
    {
      kind: 'cta', slot: state.ctaSlot, label: `#${total} CTA`, layout: state.ctaLayout, text: state.cta, account: state.ctaAccount,
      image: state.ctaSlot.image, focus: state.ctaSlot.focus,
    },
  ];
}

/** 원문 대조에 쓰는 그 장의 글 전체 */
export function checkedText(slide) {
  if (slide.kind === 'cover') return slide.title;
  if (isItemLayout(slide.layout) && slide.item) return [slide.item.name, slide.text, slide.item.meta].filter(Boolean).join('\n');
  if (slide.layout !== 'schedule') return slide.text;
  return [...slide.schedule.rows.flatMap((r) => [r.label, r.value]), slide.schedule.captions].join('\n');
}

/** 이 장에 이미지를 넣을 수 있는지 (일정 공지·CTA 는 불가. 도서소개 CTA 의 표지는 스티커로 붙임) */
export const canHoldImage = (slide) =>
  slide.kind === 'cover' || (slide.kind === 'body' && !layoutById(slide.layout).noImage);

/** 이 장을 그릴 때 이미지를 쓰는지. 직접 넣은 사진은 '본문 장에도 이미지 넣기'와 관계없이 사용 */
export const usesImage = (slide) =>
  canHoldImage(slide)
  && (slide.kind === 'cover' || !layoutById(slide.layout).photoOnly || Boolean(slide.slot.image))
  && (slide.kind === 'cover' || state.settings.bodyImages || slide.slot.source === 'upload' || layoutById(slide.layout).photoOnly);

/** AI 그림을 만들 장인지 (큐레이션 항목은 실제 사진만 쓰므로 그리지 않음) */
export const drawsImage = (slide) => usesImage(slide) && (slide.kind === 'cover' || !layoutById(slide.layout).photoOnly);

/** 그림·글자 디자인 요청에 넣는 그 장의 내용 */
export const storyText = (b) => (isItemLayout(b.layout) ? [b.item?.name, b.text].filter(Boolean).join(': ') : b.text);

export const isUploaded = (slide) => slide.slot.source === 'upload' && Boolean(slide.slot.image);

export function hasContent(slide) {
  if (slide.kind === 'cover') return state.title.trim() !== '';
  if (slide.layout === 'schedule') return slide.schedule.rows.some((r) => r.label.trim() || r.value.trim());
  return slide.text.trim() !== '' || Boolean(isItemLayout(slide.layout) && slide.item?.name.trim());
}

export const currentModel = () => state.settings.model || IMAGE_DEFAULTS.model;

// ── 브랜드 컬러 ────────────────────────────────

/** 배경을 바꿨는데 짝이 되는 글자색은 그대로면, 글자색을 대비에 맞춰 자동으로 */
export const AUTO_TEXT = { text: 'bg', ctaText: 'ctaBg' };
export const isAutoColor = (key, custom = state.settings.colors) => key in AUTO_TEXT
  && !(key in custom) && AUTO_TEXT[key] in custom;

export function effectiveColors(custom = state.settings.colors) {
  const colors = { ...BRAND.colors, ...custom };
  for (const key of Object.keys(AUTO_TEXT)) {
    if (isAutoColor(key, custom)) colors[key] = contrastText(colors[AUTO_TEXT[key]]);
  }
  // 페이지 번호 '/ 07' 같은 보조 글자도 배경이 어두우면 밝은 회색으로
  if ('bg' in custom && !('sub' in custom)) {
    colors.sub = contrastText(colors.bg) === '#FFFFFF' ? '#A9AEB8' : BRAND.colors.sub;
  }
  return colors;
}

export const brandColor = (key) => effectiveColors()[key];

/** 그림 프롬프트의 {accent}: 하프톤 포인트 색을 따로 골랐으면 그 색, 아니면 카드의 포인트 색 */
export const spotColor = (settings = state.settings) => (/^#[0-9a-f]{6}$/i.test(settings.spotColor ?? '')
  ? settings.spotColor : effectiveColors(settings.colors).accent);

export function currentFonts() {
  return { title: fontById(state.settings.titleFont), body: fontById(state.settings.bodyFont) };
}

/** 배경 없이 주인공만 오려 쓰는 썸네일: 콜라주, 타이포그래피 '꽉 채움' */
export const isCutLayout = (slide) => slide?.kind === 'cover'
  && (slide.layout === 'collage' || (slide.layout === 'typo' && pickedStyle(normalizeTypo(slide.typo)).id === 'fill'));
/** 그림 프롬프트·비율을 정할 때 쓰는 형식 이름 */
export const pictureLayout = (slide, cut) => (slide.layout === 'typo' && cut ? 'typofill' : slide.layout);

const toneImages = () => slides().filter((sl) => canHoldImage(sl) && sl.slot.image);

/**
 * 톤 기준 이미지: ① '톤 기준'을 체크한 장 → ② 가장 먼저 생성된 AI 이미지 (직접 넣은 사진은 체크했을 때만)
 * @returns {{slot:object, slide:object, kind:'photo'|'ai', manual:boolean} | null}
 */
export function toneBase() {
  const list = toneImages();
  const pick = (sl, manual) => ({ slot: sl.slot, slide: sl, kind: sl.slot.source === 'upload' ? 'photo' : 'ai', manual });
  const manual = list.find((sl) => sl.slot.isBase);
  if (manual) return pick(manual, true);
  // 콜라주 썸네일의 오려낸 사진은 그림체가 달라서 자동 기준에서 뺌
  const ai = list.filter((sl) => sl.slot.source !== 'upload' && !(isCutLayout(sl) && !isPixel(sl.slot.image))).sort((a, b) => (a.slot.aiAt ?? 0) - (b.slot.aiAt ?? 0));
  return ai.length ? pick(ai[0], false) : null;
}

/** 톤 기준 체크박스를 보여줄 장: 이미지가 2장 이상이거나, 직접 넣은 사진 */
export const canPickBase = (slide) => usesImage(slide) && Boolean(slide.slot.image)
  && (slide.slot.isBase || isUploaded(slide) || toneImages().length >= 2);

/** 톤 기준은 한 장만. null 이면 모두 해제 */
export function setToneBase(slot) {
  for (const s of [state.cover, ...state.bodies]) s.isBase = s === slot;
}
