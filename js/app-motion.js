// 모션그래픽 릴스 화면: 대본 만들기 → 확인·수정 → 그림·음성 만들기 → 미리보기 → MP4
//  카드뉴스 그림은 그대로 두고, 릴스용 조각 그림(소품 시트 2장 + 빈 배경 2장)을 따로 그림

import { VOICE_MODEL } from './config.js?v=20261224160152';
import { loadGlyphs } from './fonts.js?v=20261224160152';
import { extractPalette } from './palette.js?v=20261224160152';
import { addSpend, costFromUsage, estimateCost, formatKrw, formatUsd, recordUsage } from './pricing.js?v=20261224160152';
import { getProvider } from './providers/index.js?v=20261224160152';
import { sameness, speak } from './providers/openai-voice.js?v=20261224160152';
import { loadImage, plainText } from './render.js?v=20261224160152';
import { $, currentFonts, currentModel, hasContent, checkedText, slides, spotColor, state, touched } from './app-state.js?v=20261224160152';
import { notify } from './app-ui.js?v=20261224160152';
import { updateActions } from './app-generate.js?v=20261224160152';
import { trackOf, usdFromUsage, voiceChoice, voiceUsdForChars } from './app-voice.js?v=20261224160152';
import { motion } from './motion-state.js?v=20261224160152';
import { SCENE_TYPES, sceneText, writeMotionScript } from './motion-script.js?v=20261224160152';
import { backdropPrompt, SHEET_CELLS, sheetPrompt, splitSheet } from './motion-assets.js?v=20261224160152';
import { buildAudio, createStage, stageText } from './motion-stage.js?v=20261224160152';
import { AUDIO_RATE, encodeVideo, H, W } from './reel-encode.js?v=20261224160152';

const IMAGES = [['sheet1', '소품 1'], ['sheet2', '소품 2'], ['A', '배경 A'], ['B', '배경 B']];
const QUALITY = 'medium';
const SHAPE = 'portrait';

const busy = new Set(); // 'script' | 'make' | 다시 그리는 그림 이름
let onModeChange = () => {};

export const isMotionMode = () => $('reelsKind').value === 'motion';

const cardTexts = () => slides().filter(hasContent).map((s) => plainText(checkedText(s) ?? '').replace(/\s*\n+\s*/g, ' ').trim()).filter(Boolean);
const basisNow = () => cardTexts().join('\n');

// ── 색 ───────────────────────────────────────

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** 배경 지우기에 걸리는 초록 계열인지 */
const isGreenish = (hex) => { const [r, g, b] = rgb(hex); return g - Math.max(r, b) > 20; };
const farthest = (hex, list) => {
  const a = rgb(hex);
  const dist = (c) => rgb(c).reduce((n, v, i) => n + (v - a[i]) ** 2, 0);
  return [...list].sort((x, y) => dist(y) - dist(x))[0];
};

/** 카드 그림 (참고용): 썸네일 먼저, 없으면 본문의 첫 그림 */
const cardImage = () => slides().find((s) => s.slot.image && s.slot.source === 'ai')?.slot.image ?? null;
const refImage = () => ($('motionRef').checked ? cardImage() : null);

function look() {
  const accent = spotColor();
  const second = farthest(accent, ['#E9B949', '#2F6B8A', '#D9583B']);
  const ref = refImage();
  const fromCard = ref ? extractPalette(ref).slice(0, 3) : [];
  const palette = [...new Set([accent, second, ...fromCard])].filter((c) => /^#[0-9a-f]{6}$/i.test(c) && !isGreenish(c));
  return { accent, second, palette, ref };
}

// ── 그림 ─────────────────────────────────────

const sheetProps = (name) => motion.script.props.slice(name === 'sheet1' ? 0 : SHEET_CELLS, name === 'sheet1' ? SHEET_CELLS : SHEET_CELLS * 2);
const splitCache = new WeakMap(); // 시트 그림 → 나눈 조각
function piecesOf(img, count) {
  if (!splitCache.has(img)) splitCache.set(img, splitSheet(img, count));
  return splitCache.get(img);
}

const usedBackdrops = () => new Set(motion.script.scenes.map((s) => s.bg));
const usedProps = () => new Set(motion.script.scenes.flatMap((s) => s.actors.map((a) => a.prop)));
/** 실제로 화면에 나오는 그림만 만듦 (비용 절약) */
const neededImages = () => IMAGES.map(([name]) => name).filter((name) => (name === 'A' || name === 'B'
  ? usedBackdrops().has(name)
  : sheetProps(name).some((p) => usedProps().has(p.id))));
const missingImages = () => neededImages().filter((name) => !motion.images[name]);

async function drawImageFor(name) {
  const provider = getProvider(state.settings.provider);
  const { palette, ref } = look();
  const isSheet = name.startsWith('sheet');
  const reference = isSheet ? ref : null;
  const prompt = isSheet
    ? sheetPrompt(sheetProps(name), { palette, withReference: Boolean(reference) })
    : backdropPrompt(motion.script.backdrops[name], { palette });
  const model = currentModel();
  const { src, usage } = await provider.generate({ prompt, shape: SHAPE, quality: QUALITY, model, apiKey: state.apiKey, reference });
  const usd = costFromUsage(model, usage);
  if (usd != null) {
    addSpend(usd);
    recordUsage(model, QUALITY, `${provider.sizeFor(SHAPE)}${reference ? '+ref' : ''}`, usd);
  }
  motion.images[name] = await loadImage(src);
  touched();
  return usd ?? 0;
}

// ── 음성 ─────────────────────────────────────

const voiceOn = () => $('motionVoice').checked;
const voiceKey = (scene) => { const c = voiceChoice(); return `${c.voice}|${c.style}|${c.speed}|${sceneText(scene)}`; };
const missingVoices = () => (voiceOn() ? motion.script.scenes.filter((s) => !motion.audio.has(voiceKey(s))) : []);

async function readScene(scene) {
  const text = sceneText(scene);
  const res = await speak({ apiKey: state.apiKey, model: VOICE_MODEL.id, text, ...voiceChoice() });
  if (!res.samples.length) throw new Error('받은 음성이 비어 있습니다.');
  const usd = usdFromUsage(res.usage) ?? 0;
  if (usd) addSpend(usd);
  motion.audio.set(voiceKey(scene), { samples: res.samples, rate: res.rate, score: res.transcript ? sameness(text, res.transcript) : 1 });
  touched();
  return usd;
}

// ── 만들기 ────────────────────────────────────

function showError(e) {
  $('motionError').textContent = e ? e?.message || String(e) : '';
  $('motionError').hidden = !e;
}

function needKey() {
  if (state.apiKey) return false;
  showError('설정에서 OpenAI API 키를 먼저 입력하세요.');
  return true;
}

async function makeScript() {
  if (busy.size || needKey()) return;
  const cards = cardTexts();
  if (cards.length < 2 && $('motionSource').value.trim().length < 30) return showError('카드 글이나 원문을 먼저 넣어주세요.');
  if (Object.keys(motion.images).length && !window.confirm('대본을 다시 만들면 지금 릴스 그림도 새로 그려야 해요. 다시 만들까요?')) return;
  stopMotionPreview();
  showError(null);
  busy.add('script');
  render();
  try {
    const basis = basisNow();
    const source = $('motionSource').value;
    const { script, usd } = await writeMotionScript({ apiKey: state.apiKey, source, cards });
    addSpend(usd);
    // 고치기 전 대본을 복사해 둠 → 세트 파일에서 최종본과 비교 (프롬프트 개선용)
    const origin = { at: Date.now(), app: new URL(import.meta.url).searchParams.get('v') ?? '', source, cards, script: JSON.parse(JSON.stringify(script)) };
    Object.assign(motion, { script, origin, basis, images: {}, audio: new Map() });
    touched();
    notify(`릴스 대본을 만들었습니다 · 실사용 ${formatUsd(usd)} (${formatKrw(usd)})`);
  } catch (e) {
    showError(e);
  } finally {
    busy.delete('script');
    updateActions();
    render();
  }
}

/** 빠진 그림과 음성만 만듦. 일부가 실패해도 나머지는 남기고, 다시 누르면 실패한 것만 다시 */
async function makeAssets() {
  if (busy.size || needKey()) return;
  stopMotionPreview();
  showError(null);
  busy.add('make');
  render();
  let spent = 0;
  const errors = [];
  const step = (job) => job.then((usd) => { spent += usd; render(); }, (e) => errors.push(e?.message || String(e)));
  const voices = (async () => { for (const s of missingVoices()) await step(readScene(s)); })();
  await Promise.all([...missingImages().map((name) => step(drawImageFor(name))), voices]);
  busy.delete('make');
  if (errors.length) showError(`${[...new Set(errors)].join(' / ')} · 다시 누르면 빠진 것만 만들어요.`);
  if (spent) notify(`릴스 재료를 만들었습니다 · 실사용 ${formatUsd(spent)} (${formatKrw(spent)})`);
  updateActions();
  render();
}

async function redraw(name) {
  if (busy.size || needKey()) return;
  stopMotionPreview();
  showError(null);
  busy.add(name);
  render();
  try {
    const usd = await drawImageFor(name);
    notify(`다시 그렸습니다 · 실사용 ${formatUsd(usd)} (${formatKrw(usd)})`);
  } catch (e) {
    showError(e);
  } finally {
    busy.delete(name);
    updateActions();
    render();
  }
}

// ── 장면 준비 · 미리보기 · 저장 ─────────────────────

/** 지금 재료로 그릴 준비 (미리보기·저장·자체 검사가 씀) */
export async function buildStage() {
  const { script, images } = motion;
  const { accent, second } = look();
  const font = currentFonts().title;
  await loadGlyphs(font, [font.weights.heavy], stageText(script, state.ctaAccount));
  const sheets = await Promise.all(['sheet1', 'sheet2'].map((n) => (images[n] ? piecesOf(images[n], sheetProps(n).length) : null)));
  const pieces = script.props.map((_, i) => sheets[Math.floor(i / SHEET_CELLS)]?.pieces[i % SHEET_CELLS] ?? null);
  const tracks = script.scenes.map((s) => {
    const a = voiceOn() ? motion.audio.get(voiceKey(s)) : null;
    return a ? trackOf(a) : null;
  });
  return createStage({
    script, tracks, pieces, backdrops: images, font, accent, second, logo: state.logo, account: state.ctaAccount,
  });
}

export async function makeMotionReel({ onProgress, isCancelled }) {
  if (!motion.script) throw new Error("'대본 만들기'를 먼저 눌러주세요.");
  if (busy.size) throw new Error('재료를 만드는 중이에요. 끝난 뒤에 눌러주세요.');
  if (missingImages().length || missingVoices().length) throw new Error("빠진 그림이나 음성이 있어요. '그림·음성 만들기'를 먼저 눌러주세요.");
  return encodeVideo({
    onProgress,
    isCancelled,
    prepare: async () => {
      const stage = await buildStage();
      return { total: stage.total, draw: stage.draw, audio: buildAudio(stage.timeline, { sfx: $('motionSfx').checked }) };
    },
  });
}

let player = null; // 재생 중인 미리보기
let previewRun = 0;

export function stopMotionPreview() {
  previewRun += 1;
  if (!player) return;
  cancelAnimationFrame(player.raf);
  player.audio.close().catch(() => {});
  player = null;
  $('motionPlay').textContent = '▶ 미리보기';
}

async function playPreview() {
  if (player) { stopMotionPreview(); return; }
  stopMotionPreview();
  const run = previewRun;
  const audio = new AudioContext({ sampleRate: AUDIO_RATE });
  const stage = await buildStage();
  if (run !== previewRun) { audio.close(); return; }
  const samples = buildAudio(stage.timeline, { sfx: $('motionSfx').checked });
  if (samples) {
    const buf = audio.createBuffer(1, samples.length, AUDIO_RATE);
    buf.copyToChannel(samples, 0);
    const src = audio.createBufferSource();
    src.buffer = buf;
    src.connect(audio.destination);
    src.start();
  }
  player = { audio, raf: 0 };
  $('motionPlay').textContent = '■ 멈추기';
  const ctx = $('reelsPreview').getContext('2d');
  const begin = audio.currentTime;
  const tick = () => {
    if (!player || run !== previewRun) return;
    const t = audio.currentTime - begin;
    if (t >= stage.total) { stopMotionPreview(); return; }
    stage.draw(ctx, t);
    player.raf = requestAnimationFrame(tick);
  };
  tick();
}

/** 멈춘 미리보기: 첫 장면이 다 나온 모습 */
async function drawStill() {
  const run = previewRun;
  const canvas = $('reelsPreview');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1D1D1F';
  ctx.fillRect(0, 0, W, H);
  if (!motion.script) {
    $('reelsSummary').textContent = '대본을 만들면 길이가 표시됩니다.';
    return;
  }
  const stage = await buildStage();
  if (run !== previewRun || player || !isMotionMode()) return;
  stage.draw(ctx, Math.max(0, stage.timeline.scenes[0].len - 0.2));
  $('reelsSummary').textContent = `${motion.script.scenes.length}장면 · 약 ${Math.round(stage.total)}초 · 1080×1920 · ${voiceOn() ? '음성 포함' : '음성 없음'}`;
}

// ── 화면 ─────────────────────────────────────

function estimate() {
  const { ref } = look();
  const size = getProvider(state.settings.provider).sizeFor(SHAPE);
  const images = missingImages().reduce((n, name) => n
    + (estimateCost(currentModel(), QUALITY, `${size}${ref && name.startsWith('sheet') ? '+ref' : ''}`)?.usd ?? 0), 0);
  return images + voiceUsdForChars(missingVoices().reduce((n, s) => n + sceneText(s).length, 0));
}

function renderScenes() {
  const { script } = motion;
  $('motionScenes').replaceChildren(...(script?.scenes ?? []).map((s, i) => {
    const row = document.createElement('div');
    row.className = 'motion-scene';
    row.innerHTML = `<div class="motion-scene-head"><b></b><span class="props"></span>
      <button type="button" class="ghost icon">삭제</button></div><textarea spellcheck="false"></textarea>`;
    row.querySelector('b').textContent = `${i + 1}. ${SCENE_TYPES[s.type]}`;
    const a = voiceOn() ? motion.audio.get(voiceKey(s)) : null;
    const names = [...new Set(s.actors.map((x) => script.props[x.prop - 1]?.name))].filter(Boolean).join(', ');
    row.querySelector('.props').textContent = [names, a && a.score < 0.9 ? '⚠ 글과 다르게 읽음' : ''].filter(Boolean).join(' · ');
    const ta = row.querySelector('textarea');
    ta.value = s.say.join('\n');
    ta.rows = Math.max(1, s.say.length);
    ta.disabled = busy.size > 0;
    ta.setAttribute('aria-label', `${i + 1}번 장면 대본. 줄마다 자막 하나`);
    ta.addEventListener('change', () => {
      const say = ta.value.split('\n').map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
      if (say.length) {
        s.say = say;
        s.actors.forEach((x) => { x.at = Math.min(x.at, say.length - 1); });
        touched();
      }
      stopMotionPreview();
      render();
    });
    const del = row.querySelector('button');
    del.disabled = busy.size > 0 || script.scenes.length <= 3;
    del.addEventListener('click', () => { script.scenes.splice(i, 1); touched(); stopMotionPreview(); render(); });
    return row;
  }));
}

function renderImages() {
  if (!motion.script) return;
  $('motionImages').replaceChildren(...neededImages().map((name) => {
    const label = IMAGES.find(([n]) => n === name)[1];
    const img = motion.images[name];
    const box = document.createElement('div');
    box.className = 'motion-image';
    const thumb = document.createElement(img ? 'img' : 'div');
    thumb.className = 'thumb';
    if (img) { thumb.src = img.src; thumb.alt = label; }
    const text = document.createElement('span');
    const working = busy.has(name) || (busy.has('make') && !img);
    text.textContent = working ? `${label} 그리는 중…` : label;
    box.append(thumb, text);
    if (img) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ghost icon';
      btn.textContent = '다시 그리기';
      btn.disabled = busy.size > 0;
      btn.addEventListener('click', () => redraw(name));
      box.append(btn);
      if (name.startsWith('sheet')) {
        piecesOf(img, sheetProps(name).length).then(({ problem }) => {
          if (!problem) return;
          text.className = 'bad';
          text.textContent = `${label}: ${problem}`;
        });
      }
    }
    return box;
  }));
}

function render() {
  const on = isMotionMode();
  $('motionPanel').hidden = !on;
  $('reelsCardOptions').hidden = on;
  $('motionPlay').hidden = !on || !motion.script;
  // 목소리 고르는 칸은 하나를 두 방식이 나눠 씀
  const host = on ? $('motionVoiceHost') : $('voicePanel');
  const parts = [document.querySelector('.voice-opts'), $('voiceTrim').closest('label'), $('voiceSample')];
  if (parts[0].parentElement !== host) host.prepend(...parts);
  if (!on) return;
  const { script } = motion;
  $('motionVoiceHost').hidden = !voiceOn();
  $('motionMakeBox').hidden = !script;
  $('motionRefRow').hidden = !cardImage();
  $('motionStale').hidden = !script || motion.basis === basisNow();
  $('motionWrite').disabled = busy.size > 0;
  $('motionWrite').textContent = busy.has('script') ? '대본 쓰는 중…' : `1. 대본 ${script ? '다시 ' : ''}만들기 (예상 약 20원)`;
  renderScenes();
  renderImages();
  if (script) {
    const images = missingImages().length;
    const voices = missingVoices().length;
    $('motionMake').disabled = busy.size > 0 || !(images + voices);
    $('motionMake').textContent = busy.has('make') ? '만드는 중… (1~3분)'
      : images + voices ? `2. 그림·음성 만들기 (${[images && `그림 ${images}장`, voices && `음성 ${voices}개`].filter(Boolean).join(' · ')} · 예상 ${estimate() < 0.0075 ? '10원 미만' : `약 ${formatKrw(estimate())}`})`
        : '그림·음성 준비 완료';
  }
  if (!player) drawStill().catch(showError);
}

/** 릴스 창을 열 때 */
export function openMotion() {
  showError(null);
  // 새 글로 카드를 다시 만들었으면 원문도 새것으로
  const source = $('composeSource').value.trim();
  if (source && (!motion.source || motion.basis !== basisNow())) motion.source = source;
  $('motionSource').value = motion.source;
  render();
}

export function initMotion(onChange) {
  onModeChange = onChange;
  $('reelsKind').addEventListener('change', () => { stopMotionPreview(); render(); onModeChange(); });
  $('motionSource').addEventListener('change', () => { motion.source = $('motionSource').value.trim(); touched(); });
  $('motionWrite').addEventListener('click', makeScript);
  $('motionMake').addEventListener('click', makeAssets);
  $('motionPlay').addEventListener('click', () => playPreview().catch(showError));
  for (const id of ['motionVoice', 'motionSfx', 'motionRef', 'voiceVoice', 'voiceStyleSel', 'voiceSpeed', 'voiceTrim']) {
    $(id).addEventListener('change', () => { if (isMotionMode()) { stopMotionPreview(); render(); } });
  }
}
