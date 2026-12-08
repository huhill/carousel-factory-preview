// 슬라이드형 릴스: 지금 카드들을 9:16(1080×1920) 영상으로 이어 붙여 MP4로 내보냄 (PC 전용)
//  - 카드 사이즈가 9:16 이면 카드가 화면을 꽉 채움
//  - 그 외 사이즈(4:5, 1:1 …)는 카드를 화면 가운데에 놓고, 뒤에는 같은 카드를 흐리게 깔아 채움
//    (릴스 화면 위·아래의 계정명·캡션 영역에 글자가 가려지지 않도록 여백을 둠)
//  - 장 넘김: 페이드 / 밀기 / 없음, 카드 천천히 확대(켜기·끄기)
//  - 형광펜 칠하기: 장이 자리 잡으면 형광펜이 왼쪽부터 순서대로 칠해짐(켜기·끄기). 하나하나 이즈 인·아웃
//  - 스티커: 장이 자리 잡으면 스티커가 0.2초 간격으로 하나씩 붙고(착·뿅·툭·페이드), 그다음 형광펜이 칠해짐
//  - 영상 인코딩은 브라우저의 WebCodecs(H.264) + mp4-muxer. 소리 없는 영상 (음악은 인스타 앱에서 추가)

import { drawStickers, STICKER_TIME, stickerAnim } from './stickers.js?v=20261208134747';
import { charTimer, markOffsets, speechTimeline } from './voice-align.js?v=20261208134747';
import { initVoice, missingVoices, renderVoicePanel, voiceEnabled, voiceScript, voiceTracks } from './app-voice.js?v=20261208134747';
import { renderSlide } from './render.js?v=20261208134747';
import { $, currentFonts, currentSize, effectiveColors, isTouchDevice, slides, state, usesImage } from './app-state.js?v=20261208134747';
import { notify } from './app-ui.js?v=20261208134747';
import { downloadBlob, fileStem } from './app-export.js?v=20261208134747';

const MUXER_URL = 'https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.min.js';
// 위변조 검사(SRI): 파일 내용이 바뀌면 브라우저가 실행을 거부
const MUXER_SRI = 'sha384-/SrqGyKWdHdA1DvCUrcHH6+JyRYd598F7gKkkifPOwnNV82MrPDwG7RyV3AlJIRh';
const W = 1080;
const H = 1920;
const FIT_W = 0.92;        // 카드를 가운데 놓을 때 최대 폭 (화면 폭 대비)
const FPS = 30;
const TRANSITION = 0.45;   // 장 넘김 시간(초)
const ZOOM = 0.035;        // 한 장 동안 커지는 비율
const MARK_TIME = 0.6;     // 형광펜 하나 칠하는 시간(초)
const MARK_DELAY = 0.25;   // 장이 자리 잡은 뒤 칠하기 시작까지(초)
const MARK_STAGGER = 0.25; // 다음 형광펜이 출발하는 간격(초). 앞 것이 다 칠해지기 전에 겹쳐 출발
const STICKER_STAGGER = 0.2; // 스티커가 하나씩 붙는 간격(초)
const MARK_TAIL = 0.4;
const VOICE_DELAY = 0.2;   // 장이 자리 잡은 뒤 읽기 시작까지(초)
const VOICE_TAIL = 0.5;   // 다 읽은 뒤 넘어가기 전까지(초)
const AUDIO_RATE = 48000;     // 다 칠한 뒤 넘어가기 전까지 보여주는 시간(초)
// 릴스 화면에서 인스타 UI가 덮는 대략적인 영역 (1080×1920 기준, 미리보기에만 표시)
const UI_TOP = 220;
const UI_BOTTOM = 380;
const SAFE_H = H - UI_TOP - UI_BOTTOM; // 카드를 가운데 놓을 때는 이 사이에 들어가게 함

let running = false;
let cancelled = false;

/** 휴대폰·좁은 화면에서는 영상 만들기를 막음 */
export const isMobileLike = () => isTouchDevice() || window.innerWidth < 860;

/** 카드 사이즈가 9:16 이면 화면을 꽉 채움 */
const isFullScreen = () => {
  const { width, height } = currentSize();
  return Math.abs(width / height - W / H) < 0.01;
};

export function initReels() {
  $('reelsOpen').addEventListener('click', openReels);
  $('reelsClose').addEventListener('click', () => { if (!running) $('reelsDialog').close(); });
  $('reelsRun').addEventListener('click', runReels);
  $('reelsCancel').addEventListener('click', () => { cancelled = true; });
  for (const id of ['reelsDuration', 'reelsTransition', 'reelsZoom', 'reelsMarker', 'reelsStickerFx']) {
    $(id).addEventListener('change', () => { updateReelsSummary(); drawPreview(); });
  }
  initVoice(() => drawPreview());
}

function openReels() {
  if (isMobileLike()) {
    notify('릴스 만들기는 PC에서 진행해주세요. 휴대폰에서는 영상 만들기가 느리거나 멈출 수 있어요.', 'error');
    return;
  }
  $('reelsError').hidden = true;
  $('reelsProgress').hidden = true;
  $('reelsRun').hidden = false;
  $('reelsCancel').hidden = true;
  updateReelsSummary();
  renderVoicePanel();
  $('reelsDialog').showModal();
  drawPreview();
}

function options() {
  return {
    duration: Number($('reelsDuration').value) || 3,
    transition: $('reelsTransition').value,
    zoom: $('reelsZoom').checked,
    marker: $('reelsMarker').checked,
    stickerFx: $('reelsStickerFx').checked,
    voice: voiceEnabled(),
  };
}

function updateReelsSummary(scene = null) {
  const count = slides().length;
  const { duration } = options();
  const full = isFullScreen();
  const total = scene ? scene.total : count * duration;
  const extra = scene ? scene.lens.filter((l) => l > duration).length : 0;
  $('reelsSummary').textContent = `${count}장 × ${duration}초 = 약 ${Math.round(total)}초`
    + (extra ? ` (효과·음성에 맞춰 ${extra}장은 조금 길게)` : '') + ` · 1080×1920 · ${scene?.voices ? '음성 포함' : '소리 없음'}`;
  $('reelsMode').textContent = full
    ? '9:16 카드라 화면을 꽉 채웁니다. 위·아래 빗금 부분은 인스타 계정명·캡션에 가려질 수 있어요.'
    : '카드를 화면 가운데에 놓고 남는 곳은 흐린 배경으로 채웁니다. 9:16(1080×1920)으로 만들면 화면을 꽉 채워요.';
  $('reelsMode').classList.toggle('warn', full);
}

// ── 장면 준비 ──────────────────────────────────

/** 카드 한 장 그리기 옵션. 꽉 채우기면 1080×1920, 아니면 폭 1080 기준으로 지금 비율 그대로 */
function cardOptions(full) {
  const fonts = currentFonts();
  const colors = effectiveColors();
  const size = currentSize();
  const height = full ? H : Math.round((W * size.height) / size.width);
  return (slide, markReveal) => ({
    width: W, height, logo: state.logo, bodyImages: usesImage(slide), fonts,
    align: state.settings.align, colors, markReveal,
  });
}

/**
 * 카드들을 그림. 장마다 다 칠한 모습(final)과, 형광펜이 있으면 칠하기 전 모습(blank)도 만들어 둠.
 * 칠하는 도중의 모습은 영상 만들 때 그때그때 그림 (redraw)
 */
function renderCards(full, marker, stickerFx) {
  const optsFor = cardOptions(full);
  return slides().map((slide) => {
    // 글자 앞 스티커는 카드 그림 위에 따로 그림(붙는 효과용), 글자 뒤 스티커는 카드를 그릴 때 글자 아래에 넣음
    const stickers = (slide.slot.stickers ?? []).map((st) => ({ ...st }));
    // 효과가 있는 스티커만 차례 번호를 받음
    let k = 0;
    const order = stickers.map((st) => (stickerFx && st.effect !== 'none' ? k++ : -1));
    const hasBack = stickers.some((st) => st.layer === 'back');
    // markReveal: 형광펜 진행(없으면 다 칠함), backAnim: 글자 뒤 스티커 붙는 모양(없으면 다 붙음)
    const paint = (c, markReveal, backAnim = null) => renderSlide(c, slide, {
      ...optsFor(slide, markReveal),
      beforeText: hasBack ? (ctx) => drawStickers(ctx, stickers, ctx.canvas.width, ctx.canvas.height, backAnim, 'back') : null,
    });
    const final = document.createElement('canvas');
    const { markCount, markTexts } = paint(final);
    const card = { final, marks: marker ? markCount : 0, markTexts, stickers, order, animCount: k, hasBack };
    const work = document.createElement('canvas');
    card.redraw = (t, backAnim = null) => { paint(work, t, backAnim); return work; };
    if (card.marks) {
      card.blank = document.createElement('canvas');
      paint(card.blank, 0);
    }
    // 흐린 배경용: 카드 + 스티커가 다 붙은 모습
    card.backdropSource = document.createElement('canvas');
    card.backdropSource.width = final.width;
    card.backdropSource.height = final.height;
    const bx = card.backdropSource.getContext('2d');
    bx.drawImage(final, 0, 0);
    drawStickers(bx, stickers, final.width, final.height, null, 'front');
    return card;
  });
}

/**
 * 음성이 있는 장은 형광펜을 그 글자를 읽는 순간에 칠함.
 * 대본에서 형광펜 글자를 못 찾은 덩어리(예: 대본을 고친 경우, 계정 이름)는 앞 형광펜 뒤에 이어서 칠함
 */
function syncMarksToVoice(scene) {
  const list = slides();
  scene.cards.forEach((card, i) => {
    const v = scene.voices[i];
    if (!v || !card.marks) return;
    const script = voiceScript(list[i]);
    const offsets = markOffsets(script, card.markTexts.slice(0, card.marks));
    if (!offsets.some((o) => o != null)) return; // 하나도 못 찾으면 원래 방식
    const at = charTimer(script, speechTimeline(v.samples, v.rate));
    const base = voiceStart(scene, i);
    let prev = base;
    card.markTimes = offsets.map((o) => {
      prev = o == null ? prev + MARK_STAGGER : base + at(o);
      return prev;
    });
  });
}

/** 장 시작부터 음성을 읽기 시작하는 시점(초) */
const voiceStart = (scene, i) => (i > 0 && scene.transition !== 'none' ? TRANSITION : 0) + VOICE_DELAY;

/** 장 시작부터 스티커가 붙기 시작하는 시점(초) */
const stickerStart = (scene, i) => (i > 0 && scene.transition !== 'none' ? TRANSITION : 0) + MARK_DELAY;

/** 스티커가 다 붙는 데 걸리는 시간(초) */
const stickerSpan = (card) => (card.animCount ? STICKER_STAGGER * (card.animCount - 1) + STICKER_TIME : 0);

/** local 초 시점의 스티커 모양 계산 함수 (없으면 null = 다 붙은 모양) */
function stickerAnimAt(scene, i, local) {
  const card = scene.cards[i];
  if (!card.animCount) return null;
  const t = local - stickerStart(scene, i);
  if (t >= stickerSpan(card)) return null;
  return (j) => {
    const k = card.order[j];
    if (k < 0) return null;
    return stickerAnim(card.stickers[j].effect, (t - k * STICKER_STAGGER) / STICKER_TIME);
  };
}

/** 장 시작 후 local 초 시점에 보여줄 카드 그림 (형광펜 칠하기 반영) */
function cardAt(scene, i, local) {
  const card = scene.cards[i];
  // 글자 뒤 스티커가 붙는 중이면 카드를 다시 그려야 함
  const backAnim = card.hasBack ? stickerAnimAt(scene, i, local) : null;
  const mark = markStateAt(scene, i, local); // 'done' | 'blank' | 진행 함수
  if (!backAnim) {
    if (mark === 'done') return card.final;
    if (mark === 'blank') return card.blank;
  }
  return card.redraw(mark === 'done' ? undefined : mark === 'blank' ? 0 : mark, backAnim);
}

/** 형광펜 진행: 'done'(다 칠함·형광펜 없음) | 'blank'(시작 전) | k번째 형광펜 진행(0~1)을 주는 함수 */
function markStateAt(scene, i, local) {
  const card = scene.cards[i];
  if (!card.marks) return 'done';
  // 음성에 맞춘 장: 형광펜마다 그 글자를 읽기 시작하는 순간 출발 (칠하는 시간은 MARK_TIME 고정)
  if (card.markTimes) {
    const ts = card.markTimes;
    if (local <= Math.min(...ts)) return 'blank';
    if (local >= Math.max(...ts) + MARK_TIME) return 'done';
    return (k) => easeMark(Math.min(1, Math.max(0, (local - ts[k]) / MARK_TIME)));
  }
  // 형광펜마다 MARK_STAGGER 간격으로 겹쳐 출발, 하나하나는 항상 MARK_TIME 동안 이즈 인·아웃으로 칠해짐
  const t = local - markStart(scene, i);
  if (t <= 0) return 'blank';
  if (t >= MARK_STAGGER * (card.marks - 1) + MARK_TIME) return 'done';
  return (k) => easeMark(Math.min(1, Math.max(0, (t - k * MARK_STAGGER) / MARK_TIME)));
}

/** 장 시작부터 형광펜을 칠하기 시작하는 시점(초) */
//  (스티커가 있으면 스티커가 다 붙은 뒤에 칠함)
const markStart = (scene, i) => stickerStart(scene, i) + stickerSpan(scene.cards[i]);

/** 장마다 보여줄 시간: 기본은 고른 시간, 형광펜이 다 칠해지기에 모자라면 그 장만 늘림 */
function cardLength(scene, i) {
  const card = scene.cards[i];
  const { marks } = card;
  const v = scene.voices?.[i];
  const voiceNeed = v ? voiceStart(scene, i) + v.samples.length / v.rate + VOICE_TAIL : 0;
  if (!marks && !card.animCount && !v) return scene.duration;
  const fxNeed = card.markTimes
    ? Math.max(...card.markTimes) + MARK_TIME + MARK_TAIL
    : marks
    ? markStart(scene, i) + MARK_STAGGER * (marks - 1) + MARK_TIME + MARK_TAIL
    : stickerStart(scene, i) + stickerSpan(card) + MARK_TAIL;
  const need = Math.max(fxNeed, voiceNeed);
  return Math.max(scene.duration, Math.ceil(need * 10) / 10);
}

/** 카드를 크게 키워 흐리게 깐 배경 */
function makeBackdrop(card) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  const scale = Math.max(W / card.width, H / card.height) * 1.12;
  const dw = card.width * scale;
  const dh = card.height * scale;
  x.filter = 'blur(42px)';
  x.drawImage(card, (W - dw) / 2, (H - dh) / 2, dw, dh);
  x.filter = 'none';
  x.fillStyle = 'rgba(0,0,0,0.38)';
  x.fillRect(0, 0, W, H);
  return c;
}

/** 형광펜 칠하기 속도 곡선 (ease-in-out quint: 천천히 → 가운데서 확 → 부드럽게) */
const easeMark = (p) => (p < 0.5 ? 16 * p ** 5 : 1 - (-2 * p + 2) ** 5 / 2);
const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);

/** 카드 그림 위에 스티커 레이어를 같은 위치·크기로 겹쳐 그림 */
function drawLayer(ctx, layer, card, x, y, w, h) {
  if (!layer?.stickers.length) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / card.width, h / card.height);
  drawStickers(ctx, layer.stickers, card.width, card.height, layer.anim, 'front');
  ctx.restore();
}

function drawCard(ctx, scene, card, { offsetX = 0, zoom = 1, alpha = 1, layer = null }) {
  ctx.save();
  ctx.globalAlpha = alpha;
  if (scene.full) {
    // 화면 전체: 확대는 가운데 기준으로 살짝 잘라내며 커짐
    const w = W * zoom;
    const h = H * zoom;
    ctx.drawImage(card, (W - w) / 2 + offsetX, (H - h) / 2, w, h);
    drawLayer(ctx, layer, card, (W - w) / 2 + offsetX, (H - h) / 2, w, h);
    ctx.restore();
    return;
  }
  const w = scene.cardW * zoom;
  const h = scene.cardH * zoom;
  const x = (W - w) / 2 + offsetX;
  const y = UI_TOP + (SAFE_H - h) / 2;
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 12;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 18);
  ctx.fillStyle = '#000';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.clip();
  ctx.drawImage(card, x, y, w, h);
  drawLayer(ctx, layer, card, x, y, w, h);
  ctx.restore();
}

function drawBack(ctx, scene, i, alpha = 1) {
  if (scene.full) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(scene.backdrops[i], 0, 0);
  ctx.restore();
}

/** t 초 시점의 화면 그리기 */
function drawFrame(ctx, scene, t) {
  const { cards, transition, zoom, starts, lens } = scene;
  let i = cards.length - 1;
  while (i > 0 && t < starts[i]) i -= 1;
  const local = t - starts[i];
  const z = (l, k) => (zoom ? 1 + ZOOM * Math.min(1, Math.max(0, l / lens[k])) : 1);
  const layerAt = (k, l) => ({ stickers: cards[k].stickers, anim: stickerAnimAt(scene, k, l) });
  const inTransition = i > 0 && transition !== 'none' && local < TRANSITION;

  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  if (!inTransition) {
    drawBack(ctx, scene, i);
    drawCard(ctx, scene, cardAt(scene, i, local), { zoom: z(local, i), layer: layerAt(i, local) });
    return;
  }
  const p = ease(local / TRANSITION);
  const prevLocal = lens[i - 1] + local; // 앞 장은 계속 확대되던 흐름 그대로
  drawBack(ctx, scene, i - 1);
  drawBack(ctx, scene, i, p);
  if (transition === 'fade') {
    // 꽉 채우기는 앞 장을 그대로 두고 새 장을 겹쳐 올림 (가운데 놓기는 카드끼리 교차)
    drawCard(ctx, scene, cards[i - 1].final, { zoom: z(prevLocal, i - 1), alpha: scene.full ? 1 : 1 - p, layer: layerAt(i - 1, prevLocal) });
    drawCard(ctx, scene, cardAt(scene, i, local), { zoom: z(local, i), alpha: p, layer: layerAt(i, local) });
  } else {
    drawCard(ctx, scene, cards[i - 1].final, { zoom: z(prevLocal, i - 1), offsetX: -W * p, layer: layerAt(i - 1, prevLocal) });
    drawCard(ctx, scene, cardAt(scene, i, local), { zoom: z(local, i), offsetX: W * (1 - p), layer: layerAt(i, local) });
  }
}

function buildScene() {
  const opts = options();
  const full = isFullScreen();
  const cards = renderCards(full, opts.marker, opts.stickerFx);
  const scene = { ...opts, full, cards, backdrops: full ? [] : cards.map((c) => makeBackdrop(c.backdropSource)) };
  // 음성: 준비된 장만 (없는 장은 소리 없이)
  if (opts.voice) {
    const tracks = voiceTracks();
    if (tracks.some(Boolean)) scene.voices = tracks;
  }
  if (scene.voices) syncMarksToVoice(scene);
  scene.lens = cards.map((_, i) => cardLength(scene, i));
  scene.starts = scene.lens.map((_, i) => scene.lens.slice(0, i).reduce((a, b) => a + b, 0));
  scene.total = scene.lens.reduce((a, b) => a + b, 0);
  if (!full) {
    const { width, height } = cards[0].final;
    const fit = Math.min((W * FIT_W) / width, SAFE_H / height);
    scene.cardW = width * fit;
    scene.cardH = height * fit;
  }
  return scene;
}

/** 미리보기: 첫 장면 + 인스타 UI가 덮는 영역(빗금) 표시 */
function drawPreview() {
  const canvas = $('reelsPreview');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const scene = buildScene();
  drawFrame(ctx, scene, scene.lens[0] - 0.1); // 첫 장 끝무렵 (형광펜까지 다 칠해진 모습)
  updateReelsSummary(scene);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(0, 0, W, UI_TOP);
  ctx.fillRect(0, H - UI_BOTTOM, W, UI_BOTTOM);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (let x = -H; x < W + H; x += 48) {
    ctx.moveTo(x, 0); ctx.lineTo(x + UI_TOP, UI_TOP);
    ctx.moveTo(x, H - UI_BOTTOM); ctx.lineTo(x + UI_BOTTOM, H);
  }
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = '700 40px "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('인스타 UI 자리', W / 2, UI_TOP / 2);
  ctx.fillText('캡션·버튼 자리', W / 2, H - UI_BOTTOM / 2);
  ctx.restore();
}

// ── 영상 만들기 ────────────────────────────────

async function loadMuxer() {
  if (window.Mp4Muxer) return window.Mp4Muxer;
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = MUXER_URL;
    s.integrity = MUXER_SRI;
    s.crossOrigin = 'anonymous';
    s.referrerPolicy = 'no-referrer';
    s.onload = resolve;
    s.onerror = () => reject(new Error('영상 도구를 불러오지 못했습니다. 인터넷 연결을 확인하세요.'));
    document.head.appendChild(s);
  });
  return window.Mp4Muxer;
}

async function pickCodec() {
  // 1080×1920 은 H.264 레벨 4.0(…28)까지로 충분. 지원되는 첫 번째 설정을 사용
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.420028']) {
    const config = { codec, width: W, height: H, bitrate: 8_000_000, framerate: FPS };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
    } catch { /* 다음 후보 */ }
  }
  return null;
}

// ── 음성 ──────────────────────────────────────

async function pickAudioCodec() {
  if (!('AudioEncoder' in window) || !('AudioData' in window)) return null;
  const config = { codec: 'mp4a.40.2', sampleRate: AUDIO_RATE, numberOfChannels: 1, bitrate: 128000 };
  try {
    return (await AudioEncoder.isConfigSupported(config)).supported ? config : null;
  } catch {
    return null;
  }
}

/** 장마다 음성을 제자리에 놓은 한 줄짜리 소리 (48kHz, 24kHz 음성은 늘려서 맞춤) */
function mixVoices(scene) {
  const out = new Float32Array(Math.ceil(scene.total * AUDIO_RATE));
  scene.voices.forEach((v, i) => {
    if (!v) return;
    const start = Math.round((scene.starts[i] + voiceStart(scene, i)) * AUDIO_RATE);
    const ratio = v.rate / AUDIO_RATE;
    const n = Math.floor(v.samples.length / ratio);
    for (let k = 0; k < n && start + k < out.length; k++) {
      const pos = k * ratio;
      const j = Math.floor(pos);
      const f = pos - j;
      const a = v.samples[j];
      const b = v.samples[Math.min(j + 1, v.samples.length - 1)];
      out[start + k] = a + (b - a) * f;
    }
  });
  return out;
}

async function encodeAudio(muxer, config, samples) {
  let error = null;
  const enc = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (e) => { error = e; },
  });
  enc.configure(config);
  const STEP = 1024;
  for (let i = 0; i < samples.length; i += STEP) {
    const part = samples.subarray(i, Math.min(samples.length, i + STEP));
    const data = new AudioData({
      format: 'f32-planar', sampleRate: AUDIO_RATE, numberOfFrames: part.length, numberOfChannels: 1,
      timestamp: Math.round((i * 1e6) / AUDIO_RATE), data: part,
    });
    enc.encode(data);
    data.close();
    if (enc.encodeQueueSize > 20) await sleep(2);
  }
  await enc.flush();
  enc.close();
  if (error) throw new Error(`음성 인코딩 오류: ${error.message}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 영상을 만들어 Blob 으로 돌려줌 (취소하면 null) */
export async function makeReel(onProgress = () => {}) {
  if (!('VideoEncoder' in window) || !('VideoFrame' in window)) {
    throw new Error('이 브라우저는 영상 만들기를 지원하지 않아요. PC의 최신 Chrome이나 Edge를 써주세요.');
  }
  const { Muxer, ArrayBufferTarget } = await loadMuxer();
  const config = await pickCodec();
  if (!config) throw new Error('이 브라우저에서 H.264 영상 인코딩을 쓸 수 없어요. PC의 최신 Chrome이나 Edge를 써주세요.');

  if (voiceEnabled() && missingVoices()) {
    throw new Error(`음성이 없거나 글이 바뀐 장이 ${missingVoices()}개 있어요. '음성 만들기'를 먼저 눌러주세요.`);
  }
  const scene = buildScene();
  const total = Math.round(scene.total * FPS);
  const audioConfig = scene.voices ? await pickAudioCodec() : null;
  if (scene.voices && !audioConfig) {
    throw new Error('이 브라우저에서 음성(AAC) 인코딩을 쓸 수 없어요. PC의 최신 Chrome이나 Edge를 써주세요.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width: W, height: H, frameRate: FPS },
    ...(audioConfig ? { audio: { codec: 'aac', numberOfChannels: 1, sampleRate: AUDIO_RATE } } : {}),
    fastStart: 'in-memory',
  });
  let encodeError = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { encodeError = e; },
  });
  encoder.configure(config);

  for (let f = 0; f < total; f++) {
    if (cancelled || encodeError) break;
    drawFrame(ctx, scene, f / FPS);
    const frame = new VideoFrame(canvas, { timestamp: Math.round((f * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    encoder.encode(frame, { keyFrame: f % (FPS * 2) === 0 });
    frame.close();
    while (encoder.encodeQueueSize > 6) await sleep(4);
    if (f % 10 === 0) {
      onProgress(f / total);
      await sleep(0);
    }
  }
  if (encodeError) throw new Error(`영상 인코딩 오류: ${encodeError.message}`);
  if (cancelled) {
    encoder.close();
    return null;
  }
  await encoder.flush();
  encoder.close();
  if (audioConfig) await encodeAudio(muxer, audioConfig, mixVoices(scene));
  muxer.finalize();
  onProgress(1);
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}

async function runReels() {
  if (running) return;
  if (isMobileLike()) {
    notify('릴스 만들기는 PC에서 진행해주세요.', 'error');
    return;
  }
  running = true;
  cancelled = false;
  $('reelsError').hidden = true;
  $('reelsRun').hidden = true;
  $('reelsCancel').hidden = false;
  $('reelsProgress').hidden = false;
  const setProgress = (p) => {
    $('reelsBar').style.width = `${Math.round(p * 100)}%`;
    $('reelsPercent').textContent = `${Math.round(p * 100)}%`;
  };
  setProgress(0);
  try {
    const blob = await makeReel(setProgress);
    if (blob) {
      downloadBlob(blob, `${await fileStem()}_릴스.mp4`);
      $('reelsDialog').close();
      notify(`릴스 영상을 저장했습니다 (${(blob.size / 1024 / 1024).toFixed(1)}MB). 음악은 인스타그램 앱에서 추가하세요.`);
    }
  } catch (e) {
    $('reelsError').textContent = e?.message || String(e);
    $('reelsError').hidden = false;
  } finally {
    running = false;
    $('reelsRun').hidden = false;
    $('reelsCancel').hidden = true;
    $('reelsProgress').hidden = true;
  }
}
