// 자동 제작 한 건의 처리: 원문 → 글 구성(바로) → 그림 배치 접수 → 나중에 결과 받아 보관함 세트로
// 지금 화면의 작업(state)은 건드리지 않고, 맡길 때의 설정 복사본(job.base)만 씁니다.
//
// job.status: queued(글 만들기 전) → submitting(글 완성, 접수 전) → waiting(OpenAI 에서 그리는 중) → done | failed

import { BATCH_DISCOUNT, BRAND, CUTOUT_STYLE, IMAGE_DEFAULTS, IMAGE_STYLES, SIZE_PRESETS, TEXT_MODEL } from './config.js?v=20261210111720';
import { addSpend, costFromUsage, estimateCost, recordUsage } from './pricing.js?v=20261210111720';
import { buildComposeRequest, modernBlock, normalizeComposition } from './compose.js?v=20261210111720';
import { requestStructured } from './providers/openai-text.js?v=20261210111720';
import { batchResults, createImageBatch, findBatch, getBatch } from './providers/openai-batch.js?v=20261210111720';
import { getProvider } from './providers/index.js?v=20261210111720';
import { buildImagePrompt, imageShapeFor, PIXEL_SHOTS, SHOTS } from './prompt.js?v=20261210111720';
import { COLLAGE_FONTS } from './collage.js?v=20261210111720';
import { removeGreen } from './cutout.js?v=20261210111720';
import { markPixel } from './pixel.js?v=20261210111720';
import { fontById, loadGlyphs } from './fonts.js?v=20261210111720';
import { loadImage, plainText, renderSlide } from './render.js?v=20261210111720';
import { checkComposition } from './app-compose.js?v=20261210111720';
import { isCutCover, isPlainCover, qualityFor } from './app-generate.js?v=20261210111720';
import { clampSize, effectiveColors, layoutById, normalizeSchedule, spotColor } from './app-state.js?v=20261210111720';
import { addFinishedSet, saveJob } from './app-storage.js?v=20261210111720';

const DONE = ['completed', 'expired', 'cancelled', 'failed'];
const TEXT_USD = 0.025; // 글 구성 1회 어림값

const styleOf = (draft) => IMAGE_STYLES.find((st) => st.id === draft.settings.imageStyle) ?? IMAGE_STYLES[0];
const modelOf = (draft) => draft.settings.model || IMAGE_DEFAULTS.model;
const sizeOf = (shape) => getProvider('openai').sizeFor(shape);
function cardSize(draft) {
  if (draft.sizePreset === 'custom') return [clampSize(draft.customW), clampSize(draft.customH)];
  const p = SIZE_PRESETS.find((x) => x.id === draft.sizePreset) ?? SIZE_PRESETS[0];
  return [p.w, p.h];
}
const coverOf = (draft) => ({
  kind: 'cover', layout: draft.coverLayout, title: draft.title, seed: draft.coverSeed, photoColor: draft.coverPhotoColor, credit: '',
});

/** 세트 하나의 예상 비용(USD). 그림은 배치 반값. 품질 단가를 모르면 null */
export function estimateSet(draft, bodyCount) {
  const [w, h] = cardSize(draft);
  const one = (slide) => estimateCost(modelOf(draft), qualityFor(slide, draft.settings), sizeOf(imageShapeFor(slide.kind, w, h, slide.layout)))?.usd;
  const cover = one(coverOf(draft));
  const body = draft.settings.bodyImages ? one({ kind: 'body', layout: 'basic' }) : 0;
  if (cover == null || body == null) return null;
  return TEXT_USD + (cover + body * bodyCount) * BATCH_DISCOUNT;
}

/** AI 가 준 글 → 보관함 세트의 글 (맡길 때의 설정 + 새 내용) */
function makeDraft(result, source, base) {
  const check = checkComposition(result, source);
  const cta = result.cta || BRAND.defaultCta;
  return {
    ...base,
    title: result.title,
    titleAlts: check.titleAlts,
    fileKeys: result.fileKeyword ? Object.fromEntries(check.titleAlts.map((t) => [t, result.fileKeyword])) : {},
    cta,
    ctaAlts: check.ctaAlts,
    bodies: result.slides.map((sl, i) => ({
      text: sl.text,
      layout: layoutById(sl.layout).id,
      schedule: normalizeSchedule(sl.layout === 'schedule' ? { rows: sl.rows, captions: sl.captions.join('\n') } : null),
      credit: '', creditMark: true, textPos: 'bottom', textStyle: 'shadow',
      check: check.bodies[i],
    })),
    caption: result.caption,
    hashtags: result.hashtags.join(' '),
    coverCheck: check.cover,
    ctaCheck: check.cta,
    captionCheck: check.caption,
  };
}

/** 그림이 필요한 장마다 요청 하나. 동시에 그리므로 첫 그림의 색 대신 미리 정한 색 조합을 모두에게 */
function makeRequests(draft, palette) {
  const [w, h] = cardSize(draft);
  const style = styleOf(draft);
  const accent = spotColor(draft.settings);
  const weak = draft.settings.refStrength === 'weak';
  const shots = style.pixel ? PIXEL_SHOTS : SHOTS;
  const list = [{ key: 'cover', slide: coverOf(draft) }];
  if (draft.settings.bodyImages) {
    draft.bodies.forEach((b, i) => {
      if (!layoutById(b.layout).noImage && b.text.trim()) list.push({ key: `b${i}`, slide: { kind: 'body', layout: b.layout, text: b.text, index: i } });
    });
  }
  return list.map(({ key, slide }) => {
    const prompt = buildImagePrompt({
      kind: slide.kind,
      layout: slide.layout,
      title: plainText(draft.title),
      text: plainText(slide.text ?? ''),
      bodies: draft.bodies.map((b) => plainText(b.text)),
      style: (isPlainCover(slide, style) ? CUTOUT_STYLE : style.text).replace('{accent}', accent),
      pixel: Boolean(style.pixel),
      mono: Boolean(style.mono),
      palette: weak || isCutCover(slide, style) ? [] : palette,
      withReference: false,
      photo: null,
      strength: weak ? 'weak' : 'medium',
      textPos: 'bottom',
      shot: slide.kind === 'body' && slide.layout === 'basic' ? shots[slide.index % shots.length] : null,
    });
    return {
      key,
      body: { model: modelOf(draft), prompt, size: sizeOf(imageShapeFor(slide.kind, w, h, slide.layout)), quality: qualityFor(slide, draft.settings), n: 1 },
    };
  });
}

async function writeText(job, apiKey) {
  const request = buildComposeRequest({
    source: job.source,
    slideCount: job.count === 'auto' ? 'auto' : Number(job.count),
    tone: job.tone,
    allowSchedule: true,
    withPalette: true,
    modern: job.modern === true ? 'source' : (job.modern || null), // 예전 작업은 true = 원문 속 요즘 사례
  });
  const { data, usage } = await requestStructured({
    apiKey, model: TEXT_MODEL.id, reasoning: job.base.settings.composeEffort || TEXT_MODEL.reasoning, ...request,
  });
  if (usage) addSpend(((usage.input_tokens ?? 0) * TEXT_MODEL.price.input + (usage.output_tokens ?? 0) * TEXT_MODEL.price.output) / 1e6);
  const result = normalizeComposition(data);
  if (result.insufficient || !result.slides.length) {
    throw new Error(`원문 정보가 부족해요. ${result.missing || '구체적인 내용이 담긴 글로 바꿔주세요.'}`);
  }
  job.draft = makeDraft(result, job.source + modernBlock(job.modern), job.base); // 고른 요즘 이야기는 확인한 자료로 대조
  job.requests = makeRequests(job.draft, result.palette);
  job.name = plainText(result.title).replace(/\s+/g, ' ').trim().slice(0, 30) || job.name;
}

/** 글 만들기 → 그림 맡기기. 중간에 멈췄던 작업도 멈춘 곳부터 이어서 함 */
export async function startJob(job, apiKey, onChange) {
  const step = async (patch) => { Object.assign(job, patch); await saveJob(job); onChange(); };
  try {
    if (!job.draft) {
      await step({ status: 'queued', error: '' });
      await writeText(job, apiKey);
    }
    // 접수를 시도한 적이 있으면 이미 맡겨졌는지 먼저 확인 (두 번 결제 방지)
    const tag = `${job.id}-${job.attempt}`;
    const found = job.sent ? await findBatch(apiKey, tag) : null;
    await step({ status: 'submitting', error: '', sent: true });
    const batch = found ?? await createImageBatch({ apiKey, tag, requests: job.requests });
    await step({ status: 'waiting', batchId: batch.id, sentAt: Date.now(), progress: 0 });
  } catch (e) {
    await step({ status: 'failed', error: e?.message || String(e) });
  }
}

/** 그림이 다 됐는지 확인하고, 끝났으면 세트로 저장. @returns {Promise<boolean>} 새 세트가 생겼는지 */
export async function checkJob(job, apiKey, onChange) {
  const step = async (patch) => { Object.assign(job, patch); await saveJob(job); onChange(); };
  try {
    const batch = await getBatch(apiKey, job.batchId);
    if (!DONE.includes(batch.status)) {
      await step({ progress: batch.request_counts?.completed ?? 0, cancelling: batch.status === 'cancelling', error: '' });
      return false;
    }
    const { images, error } = await batchResults(apiKey, batch);
    if (!images.size) {
      // 다시 시도하면 새로 맡기도록 이름표 번호를 올림
      const why = { cancelled: '취소했습니다.', expired: '24시간 안에 끝나지 않아 취소됐습니다. 비용은 나가지 않았어요.' }[batch.status];
      await step({ status: 'failed', error: why || error || '그림을 만들지 못했습니다.', attempt: job.attempt + 1, sent: false, batchId: null, cancelling: false });
      return false;
    }
    const missing = job.requests.length - images.size;
    const setId = await finish(job, images);
    for (const r of job.requests) {
      const usd = costFromUsage(r.body.model, images.get(r.key)?.usage);
      if (usd == null) continue;
      addSpend(usd * BATCH_DISCOUNT);
      recordUsage(r.body.model, r.body.quality, r.body.size, usd); // 실측 평균은 정가로 기록
    }
    Object.assign(job, { status: 'done', setId, missing });
    onChange();
    return true;
  } catch (e) {
    // 네트워크·저장 공간 문제 등: 계속 기다리되, 큰 결과 파일을 자꾸 받지 않게 10분 뒤에 다시 확인
    await step({ error: e?.message || String(e), holdUntil: Date.now() + 600000 });
    return false;
  }
}

/** 받은 그림을 다듬어 보관함 세트로 저장 */
async function finish(job, results) {
  const { draft } = job;
  const style = styleOf(draft);
  const cover = coverOf(draft);
  const now = Date.now();
  const blobs = new Map();
  let coverImage = null;
  const media = async (key, order) => {
    const slot = { image: null, source: null, isBase: false, aiAt: 0, photoNote: null, pixel: false, focus: { x: 0.5, y: 0.5, zoom: 1 }, stickers: [] };
    const got = results.get(key);
    if (!got) return slot;
    let { src } = got;
    if (key === 'cover') {
      coverImage = await loadImage(src);
      const cut = isCutCover(cover, style) ? removeGreen(coverImage) : null;
      if (cut) { src = cut; coverImage = await loadImage(cut); }
      if (style.pixel) markPixel(coverImage);
    }
    const id = `m${job.id}${job.attempt}${key}`;
    blobs.set(id, await (await fetch(src)).blob());
    return { ...slot, image: id, source: 'ai', aiAt: now + order, pixel: Boolean(style.pixel) };
  };
  const work = { draft, cover: await media('cover', 0), cta: await media('cta', 0), bodies: [], setId: null };
  for (let i = 0; i < draft.bodies.length; i++) work.bodies.push(await media(`b${i}`, i + 1));
  const set = {
    id: `auto-${job.id}`, name: job.name, savedAt: now, count: draft.bodies.length + 2, thumb: await thumbnail(draft, cover, coverImage), work,
  };
  const missing = job.requests.length - results.size;
  // 끝난 작업 기록에는 원문·요청문을 남기지 않음
  const record = { id: job.id, createdAt: job.createdAt, name: job.name, status: 'done', setId: set.id, missing, error: '' };
  await addFinishedSet(set, blobs, record);
  return set.id;
}

async function thumbnail(draft, cover, image) {
  try {
    const [width, height] = cardSize(draft);
    const fonts = { title: fontById(draft.settings.titleFont), body: fontById(draft.settings.bodyFont) };
    await Promise.all([fonts.title, ...(cover.layout === 'collage' ? COLLAGE_FONTS : [])]
      .map((f) => loadGlyphs(f, [f.weights.heavy, f.weights.bold], `가${draft.title}`)));
    const full = document.createElement('canvas');
    renderSlide(full, { ...cover, image, focus: { x: 0.5, y: 0.5, zoom: 1 } }, {
      width, height, fonts, bodyImages: true, colors: effectiveColors(draft.settings.colors), align: draft.settings.align,
    });
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = Math.round((full.height / full.width) * 160);
    c.getContext('2d').drawImage(full, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.75);
  } catch {
    return ''; // 미리보기가 없어도 세트는 저장
  }
}
