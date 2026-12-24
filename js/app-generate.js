// AI 이미지 생성 · 예상/실제 비용 · 톤 기준 표시 · 로딩 화면

import { BRAND, CUTOUT_STYLE, IMAGE_STYLES } from './config.js?v=20261224164555';
import { addSpend, costFromUsage, estimateCost, formatKrw, formatUsd, getSpend, recordUsage } from './pricing.js?v=20261224164555';
import { getProvider } from './providers/index.js?v=20261224164555';
import { removeGreen } from './cutout.js?v=20261224164555';
import { markPixel } from './pixel.js?v=20261224164555';
import { buildImagePrompt, imageShapeFor, PIXEL_SHOTS, SHOTS } from './prompt.js?v=20261224164555';
import { loadImage, plainText } from './render.js?v=20261224164555';
import { ensurePhotoNote, photoNote } from './photo-note.js?v=20261224164555';
import { extractPalette } from './palette.js?v=20261224164555';
import { drawLettering, letteringCost, needsLettering, planCover } from './app-typo.js?v=20261224164555';
import { $, CENTER, currentModel, currentSize, hasContent, isCutLayout, isUploaded, drawsImage, pictureLayout, slides, spotColor, state, storyText, toneBase, usesImage } from './app-state.js?v=20261224164555';
import { hideNotice, notify } from './app-ui.js?v=20261224164555';
import { toggleSettings } from './app-settings.js?v=20261224164555';
import { dropAutoCredit } from './app-media.js?v=20261224164555';
import { scheduleRender } from './app-cards.js?v=20261224164555';
import { downloadZip } from './app-export.js?v=20261224164555';

// ── 이미지 생성 ─────────────────────────────────

export function pendingSlides() {
  return slides().filter((s) => drawsImage(s) && hasContent(s) && (!s.slot.image || needsLettering(s)));
}

/** '전부 다시 그리기' 대상: 그림을 쓰는 장 전부 (직접 넣은 사진은 그대로 둠) */
export function redrawSlides() {
  return slides().filter((s) => drawsImage(s) && hasContent(s) && !isUploaded(s));
}

const hasAiImage = () => slides().some((s) => usesImage(s) && s.slot.image && s.slot.source === 'ai');

export function redrawAll() {
  const targets = redrawSlides();
  if (!targets.length || state.busy) return;
  if (!confirm(`그림 ${targets.length}장을 모두 새로 그립니다 (직접 넣은 사진은 그대로).\n${costText(targets)}\n지금 그림은 새 그림으로 바뀝니다. 진행할까요?`)) return;
  generate(targets, { redraw: true, all: true });
}

export const QUALITY_RANK = ['low', 'medium', 'high', 'xhigh', 'max'];

/** 썸네일 옵션이 켜져 있으면 최소 high, 기본 품질이 더 높으면 기본 품질을 따름 */
export function qualityFor(slide, settings = state.settings) {
  const base = settings.quality;
  if (slide.kind !== 'cover' || !settings.coverHigh) return base;
  return QUALITY_RANK.indexOf(base) > QUALITY_RANK.indexOf('high') ? base : 'high';
}

/** 톤 기준 이미지 참고 강도 (예전 체크박스 설정도 읽음) */
export const refStrength = () => state.settings.refStrength
  ?? (state.settings.coverReference === false ? 'weak' : 'medium');
// 썸네일(톤 기준) 그림 자체를 함께 보내는 건 '강'일 때만. 첨부하면 배경·구도까지 따라 그려서 장면이 반복되기 쉬움
const attachesReference = () => refStrength() === 'strong';

export function sizeKeyFor(slide, willHaveBase = Boolean(toneBase())) {
  const { width, height } = currentSize();
  const shape = imageShapeFor(slide.kind, width, height, pictureLayout(slide, isCutCover(slide)));
  let provider;
  try { provider = getProvider(state.settings.provider); } catch { return shape; }
  const size = provider.sizeFor?.(shape) ?? shape;
  const base = toneBase();
  const isBase = base && base.slot === slide.slot;
  return !isBase && willHaveBase && base?.kind !== 'photo' && attachesReference() && provider.supportsReference ? `${size}+ref` : size;
}

/** 기준이 아직 없을 때 먼저 만들어 기준으로 삼을 장: 썸네일, 없으면 첫 장 */
const leadOf = (targets) => (toneBase() ? null : targets.find((t) => t.kind === 'cover' && !isCutCover(t)) ?? targets.find((t) => !isCutCover(t)) ?? null);

/** 전부 다시 그릴 때 먼저 그릴 장: 지금 톤 기준인 AI 그림 (사진이 기준이면 기준은 그대로라 먼저 그릴 장 없음) */
function leadForAll(targets) {
  const base = toneBase();
  if (!base) return leadOf(targets);
  return base.kind === 'ai' ? targets.find((t) => t.slot === base.slot) ?? null : null;
}

const currentStyle = () => IMAGE_STYLES.find((st) => st.id === state.settings.imageStyle) ?? IMAGE_STYLES[0];
/** 콜라주·타이포그래피 '꽉 채움' 썸네일: 주인공만 오려 쓰는 그림 (픽셀아트는 그대로 붙임) */
export const isCutCover = (slide, style = currentStyle()) => Boolean(isCutLayout(slide) && !style.pixel);
/** 콜라주 중 그림체 대신 또렷한 사진으로 만드는 경우: 흑백이거나 종이 콜라주 그림체 */
export const isPlainCover = (slide, style = currentStyle()) => slide?.layout === 'collage' && isCutCover(slide, style) && Boolean(!slide.photoColor || style.plain);

/** 이 장을 만들 때 톤 기준 이미지를 참고 이미지로 함께 보낼지 (직접 넣은 사진은 보내지 않음) */
export function usesReference(slide, provider, base = toneBase()) {
  // 썸네일만 그림체가 다를 때는 서로 따라 그리지 않게
  if (isCutCover(slide) || isCutCover(base?.slide)) return false;
  return Boolean(base && base.kind === 'ai' && base.slot !== slide.slot && attachesReference() && provider?.supportsReference);
}

/** 대상 장들의 예상 비용. 하나라도 추정 불가면 unknown 에 개수 */
export function costOf(targets) {
  let usd = 0;
  let unknown = 0;
  let measured = 0;
  const lead = leadOf(targets);
  for (const slide of targets) {
    const letters = needsLettering(slide) ? letteringCost() : null;
    // 그림은 있고 글자만 없는 타이포그래피 썸네일은 글자값만
    const est = slide.slot.image && letters ? { usd: 0, measured: letters.measured }
      : estimateCost(currentModel(), qualityFor(slide), sizeKeyFor(slide, slide !== lead));
    if (!est) { unknown += 1; continue; }
    usd += est.usd + (letters?.usd ?? 0);
    if (est.measured) measured += 1;
  }
  return { usd, unknown, measured, total: targets.length };
}

export function costText(targets) {
  const c = costOf(targets);
  if (c.unknown === c.total) return '예상 비용은 첫 생성 후 표시';
  const basis = c.measured === c.total ? '실측 평균' : c.measured ? `실측 ${c.measured}/${c.total}장` : '추정';
  const extra = c.unknown ? ` + ${c.unknown}장 미정` : '';
  return `예상 약 ${formatUsd(c.usd)} · ${formatKrw(c.usd)}${extra} (${basis})`;
}

export function updateActions() {
  const pending = pendingSlides();
  const gen = $('generate');
  gen.disabled = state.busy || pending.length === 0;
  gen.textContent = state.busy ? '생성 중…' : `이미지 생성 (${pending.length}장)`;
  const again = $('redrawAll');
  again.hidden = !hasAiImage();
  again.disabled = state.busy;
  again.textContent = `전부 다시 그리기 (${redrawSlides().length}장)`;
  $('downloadZip').disabled = state.busy;
  $('cost').textContent = pending.length ? costText(pending) : '';

  const spend = getSpend();
  renderToneStrip();
  $('spendTotal').textContent = `누적 실사용 ${formatUsd(spend.usd)} · ${formatKrw(spend.usd)} (${spend.count}회)`;
  const since = new Date(spend.since);
  $('spend').title = Number.isNaN(since.getTime()) ? '' : `${since.toLocaleDateString('ko-KR')}부터 이 브라우저에서 생성한 합계`;
}

/**
 * redraw: 그림이 이미 있어도 새로 그림 (카드의 '다시 생성')
 * all: '전부 다시 그리기'. 지금 톤 기준(AI 그림)을 먼저 새로 그리고, 나머지는 새 기준을 따라 그림
 */
export async function generate(targets, { redraw = false, all = false } = {}) {
  if (!targets.length) return;
  if (!state.apiKey) {
    toggleSettings(true);
    $('apiKey').focus();
    return notify('OpenAI API 키를 먼저 입력하세요.', 'error');
  }
  let provider;
  try { provider = getProvider(state.settings.provider); } catch (e) { return notify(e.message, 'error'); }

  hideNotice();
  state.busy = true;
  targets.forEach((s) => { s.slot.status = 'loading'; s.slot.error = ''; });
  scheduleRender();

  const { width, height } = currentSize();
  // 톤 기준이 아직 없으면 한 장을 먼저 만들어 기준으로 삼음 (있으면 전부 동시에)
  const lead = all ? leadForAll(targets) : leadOf(targets);
  const queue = targets.filter((t) => t !== lead);
  let done = 0;
  showLoader(targets.length);
  // 직접 넣은 사진이 기준이면 특징 메모를 먼저 준비 (사진마다 처음 한 번만)
  const base = toneBase();
  const needsNote = base?.kind === 'photo' && refStrength() !== 'weak' && targets.some((t) => t.slot !== base.slot);
  const noteFailed = needsNote && !(await ensurePhotoNote(base.slot.image, state.apiKey));
  if (lead) {
    await generateOne(provider, lead, width, height, redraw);
    done += 1;
    updateLoader(done, targets.length);
    scheduleRender();
  }
  const worker = async () => {
    while (queue.length) {
      const slide = queue.shift();
      await generateOne(provider, slide, width, height, redraw);
      done += 1;
      updateLoader(done, targets.length);
      scheduleRender();
    }
  };
  try {
    if (queue.length) await Promise.all(Array.from({ length: Math.min(state.settings.concurrency, queue.length) }, worker));
  } finally {
    hideLoader();
  }

  state.busy = false;
  const failed = targets.filter((s) => s.slot.status === 'error' || (s.layout === 'typo' && s.slot.letterStatus === 'error'));
  if (failed.length) notify(`${failed.length}장 생성에 실패했습니다. 카드의 메시지를 확인하세요.`, 'error');
  else if (noteFailed) notify('톤 기준 사진의 특징을 읽지 못해 색감만 반영했습니다.');
  scheduleRender();
}

export function renderToneStrip() {
  const strip = $('toneStrip');
  const base = toneBase();
  strip.hidden = !base;
  if (!base) { $('toneLabel').textContent = ''; return; }
  const what = base.kind === 'photo' ? '직접 넣은 사진' : 'AI 이미지';
  const where = base.slide.kind === 'cover' ? '#1 썸네일' : `#${base.slide.index}`;
  const mode = base.kind === 'photo' && refStrength() !== 'weak' ? '색감·복장·사물 느낌만 가볍게'
    : { strong: '그림체 최대한 맞춤', medium: '색감만 참고 · 장면은 다르게', weak: '그림체 프리셋만' }[refStrength()];
  $('toneLabel').textContent = `톤 기준: ${where} ${what} · ${mode}${base.manual ? ' · 직접 지정' : ''}`;
  $('toneChips').innerHTML = extractPalette(base.slot.image)
    .map((c) => `<span class="chip" style="background:${c}" title="${c}"></span>`).join('');
}

// ── 생성 중 로딩 화면 ─────────────────────────

export const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// 로딩 영상: 숨긴 영상을 재생하면서 화면(canvas)에는 초당 12장만 옮겨 그림 → 손그림 애니메이션 느낌
const LOADER_FPS = 12;
let loaderTimer = null;

export function showLoader(total) {
  updateLoader(0, total);
  $('loader').hidden = false;
  const video = $('loaderVideo');
  if (reduceMotion()) return; // 움직임 줄이기 설정이면 첫 장면(포스터)만
  video.play().catch(() => { /* 자동 재생이 막히면 포스터 이미지만 표시 */ });
  const canvas = $('loaderCanvas');
  const ctx = canvas.getContext('2d');
  clearInterval(loaderTimer);
  loaderTimer = setInterval(() => {
    if (video.readyState >= 2) ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  }, 1000 / LOADER_FPS);
}

export function updateLoader(done, total) {
  $('loaderCount').textContent = `${done} / ${total}장 완료`;
  $('loaderBar').style.width = `${total ? (done / total) * 100 : 0}%`;
}

export function hideLoader() {
  $('loader').hidden = true;
  $('loaderVideo').pause();
  clearInterval(loaderTimer);
  loaderTimer = null;
}

/** 한 장 만들기. 타이포그래피 썸네일은 스타일을 먼저 정한 뒤 그림과 제목 글자를 동시에 */
export async function generateOne(provider, slide, width, height, redraw = false) {
  const picture = redraw || !slide.slot.image;
  // '다시 생성'은 그림만. 글자는 따로 다시 뽑음
  if (!needsLettering(slide) || (redraw && slide.slot.lettering)) return drawPicture(provider, slide, width, height);
  const planned = await planCover();
  const now = { ...slide, typo: state.cover.typo };
  await Promise.all([picture ? drawPicture(provider, now, width, height) : null, planned ? drawLettering(provider) : null]);
  if (!picture) slide.slot.status = 'done';
}

async function drawPicture(provider, slide, width, height) {
  const { slot } = slide;
  // 다시 생성하면 권하는 구도를 다음 것으로 (같은 느낌 반복 방지)
  if (slot.image && slot.source === 'ai') slot.shotShift = (slot.shotShift ?? 0) + 1;
  // 톤 기준 이미지: 대표 색은 항상(무료), 그림 자체는 설정이 켜져 있을 때만 참고 이미지로 함께 보냄
  const base = toneBase();
  const baseImage = base && base.slot !== slot ? base.slot.image : null;
  // 대표 색(컬러칩)은 '강'·'중'에서만 반영 ('약'은 그림체 프리셋만)
  const palette = baseImage && refStrength() !== 'weak' ? extractPalette(baseImage) : [];
  const withReference = usesReference(slide, provider, base);
  const style = currentStyle();
  const cutCover = isCutCover(slide);
  const shots = style.pixel ? PIXEL_SHOTS : SHOTS;
  const prompt = buildImagePrompt({
    kind: slide.kind,
    layout: pictureLayout(slide, cutCover),
    title: plainText(state.title),
    text: slide.kind === 'body' ? plainText(slot.text) : '',
    bodies: state.bodies.map((b) => plainText(storyText(b))),
    style: (isPlainCover(slide) ? CUTOUT_STYLE : style.text).replace('{accent}', spotColor()),
    pixel: Boolean(style.pixel),
    mono: Boolean(style.mono),
    palette: cutCover ? [] : palette,
    withReference,
    photo: base?.kind === 'photo' && baseImage && refStrength() !== 'weak' ? photoNote(baseImage) : null,
    // 사진 기준은 '강'이어도 가볍게만
    strength: base?.kind === 'photo' && refStrength() === 'strong' ? 'medium' : refStrength(),
    textPos: slide.textPos ?? 'bottom',
    shot: slide.kind === 'body' && slide.layout === 'basic'
      ? shots[((slide.index - 2) + (slot.shotShift ?? 0)) % shots.length]
      : null,
  });
  const model = currentModel();
  const quality = qualityFor(slide);
  const shape = imageShapeFor(slide.kind, width, height, pictureLayout(slide, cutCover));
  try {
    const result = await provider.generate({
      prompt, shape, quality, model, apiKey: state.apiKey, reference: withReference ? baseImage : null,
    });
    const { src, usage } = typeof result === 'string' ? { src: result, usage: null } : result;
    let image = await loadImage(src);
    if (cutCover) {
      // 배경을 못 지우면 원래 그림 그대로 씀 (찢은 사진으로 붙음)
      const cut = removeGreen(image);
      if (cut) image = await loadImage(cut);
    }
    if (style.pixel) markPixel(image);
    // 처음 생성된 순서 (다시 생성해도 순서는 그대로)
    if (!slot.image || slot.source !== 'ai') slot.aiAt = Date.now();
    slot.image = image;
    slot.source = 'ai';
    dropAutoCredit(slot);
    slot.focus = CENTER();
    slot.status = 'done';

    // 실제 비용 기록: 응답에 사용량이 있을 때만 (단가를 모르면 금액은 비움)
    if (usage) {
      const usd = costFromUsage(model, usage);
      slot.lastUsage = { usd, quality, outputTokens: usage.output_tokens, reference: withReference };
      if (usd != null) {
        addSpend(usd);
        const size = provider.sizeFor?.(shape) ?? shape;
        recordUsage(model, quality, withReference ? `${size}+ref` : size, usd);
      }
    } else {
      slot.lastUsage = null;
    }
  } catch (e) {
    slot.status = 'error';
    slot.error = e?.message || String(e);
  }
}
