// 릴스 음성(TTS): 장마다 읽을 대본 → OpenAI Realtime 으로 음성 만들기 → 릴스 영상에 소리로 넣음
//  - 대본 기본값은 카드 글자 그대로 (꾸밈 기호 빼고). 릴스 창에서 장마다 고칠 수 있음
//  - 만든 음성은 메모리에 보관. 대본·목소리·말투가 그대로면 다시 만들지 않음 (비용 절약)
//  - 읽은 문장을 원문과 비교해서 많이 다르면 '확인 필요' 표시

import { VOICE_LABELS, VOICE_MODEL, VOICE_STYLES, VOICES } from './config.js?v=20261223114936';
import { plainText } from './render.js?v=20261223114936';
import { $, isItemLayout, slides, state, touched } from './app-state.js?v=20261223114936';
import { addSpend, formatKrw, formatUsd } from './pricing.js?v=20261223114936';
import { notify } from './app-ui.js?v=20261223114936';
import { updateActions } from './app-generate.js?v=20261223114936';
import { sameness, speak } from './providers/openai-voice.js?v=20261223114936';
import { shortenPauses } from './voice-align.js?v=20261223114936';

const MATCH_OK = 0.9; // 이보다 덜 같으면 확인 필요
let changed = () => {}; // 릴스 미리보기·예상 길이 다시 계산

const voice = {
  voiceId: VOICES[0],
  styleId: VOICE_STYLES[0].id, // 말투 선택지 id
  speed: 1,                    // 말 빠르기 (API 공식 속도 옵션, 바꾸면 다시 만들어야 함)
  trimPauses: true,            // 긴 쉼 줄이기 (만든 음성에 바로 적용, 무료)
  scripts: new Map(), // slotId → 직접 고친 대본
  audio: new Map(),   // slotId → { key, samples, rate, transcript, score, usd }
  busy: false,
};

const oneLine = (s) => plainText(s ?? '').replace(/\s*\n+\s*/g, ' ').trim();

/** 카드 글자로 만든 기본 대본 */
export function defaultScript(slide) {
  if (slide.kind === 'cover') return oneLine(state.title);
  if (slide.kind === 'cta') return oneLine(state.cta);
  if (slide.layout === 'schedule') {
    const rows = (slide.schedule?.rows ?? []).filter((r) => r.label || r.value)
      .map((r) => `${oneLine(r.label)} ${oneLine((r.value ?? '').replace(/\n+/g, ', '))}`.trim());
    return rows.join('. ');
  }
  if (isItemLayout(slide.layout)) return [slide.item?.name, slide.text].map(oneLine).filter(Boolean).join('. ');
  // 정리 장은 제목과 이름만 이어서 읽음
  if (slide.layout === 'curList') return [slide.text, (slide.items ?? []).map((it) => oneLine(it.name)).filter(Boolean).join(', ')].map(oneLine).filter(Boolean).join('. ');
  return oneLine(slide.text);
}

const scriptOf = (slide) => voice.scripts.get(slide.slot.id) ?? defaultScript(slide);
/** 이 장에서 실제로 읽는 대본 */
export const voiceScript = (slide) => scriptOf(slide);
/** 지금 고른 말투 문장 */
const styleText = () => (VOICE_STYLES.find((s) => s.id === voice.styleId) ?? VOICE_STYLES[0]).text;
const keyOf = (slide) => `${voice.voiceId}|${styleText()}|${scriptOf(slide)}${voice.speed !== 1 ? `|x${voice.speed}` : ''}`;

function statusOf(slide) {
  const text = scriptOf(slide);
  if (!text) return { state: 'empty' };
  const a = voice.audio.get(slide.slot.id);
  if (!a) return { state: 'none' };
  if (a.key !== keyOf(slide)) return { state: 'stale' };
  return { state: a.score < MATCH_OK ? 'check' : 'ready', a };
}

const needsVoice = () => slides().filter((sl) => ['none', 'stale'].includes(statusOf(sl).state));

/** 예상 비용 (글자 수로 읽는 시간 어림) */
const estimateUsd = (list) => voiceUsdForChars(list.reduce((n, sl) => n + scriptOf(sl).length, 0));
export function voiceUsdForChars(chars) {
  const sec = chars / VOICE_MODEL.charsPerSec;
  const p = VOICE_MODEL.price;
  return (sec * VOICE_MODEL.tokensPerSec * p.audioOut + chars * 2 * p.textIn + chars * 1.5 * p.textOut) / 1e6;
}

export function usdFromUsage(u) {
  if (!u) return null;
  const p = VOICE_MODEL.price;
  const audioOut = u.output_token_details?.audio_tokens ?? u.output_tokens ?? 0;
  const textOut = u.output_token_details?.text_tokens ?? 0;
  const textIn = u.input_tokens ?? 0;
  return (audioOut * p.audioOut + textOut * p.textOut + textIn * p.textIn) / 1e6;
}

// ── 릴스에서 쓰는 부분 ─────────────────────────

export const voiceEnabled = () => $('reelsVoice').checked;

// ── 저장(보관함)용 ─────────────────────────────

/** 목소리·말투·직접 고친 대본·만든 음성 (slotId 기준) */
export const voiceData = () => ({
  voiceId: voice.voiceId,
  styleId: voice.styleId,
  speed: voice.speed,
  trimPauses: voice.trimPauses,
  scripts: [...voice.scripts],
  audio: [...voice.audio],
});

/** 저장해 둔 음성 정보 되살리기 */
export function restoreVoice(data) {
  if (!data) return;
  if (data.voiceId) voice.voiceId = data.voiceId;
  if (data.styleId) voice.styleId = data.styleId;
  if (data.speed) voice.speed = data.speed;
  if (typeof data.trimPauses === 'boolean') voice.trimPauses = data.trimPauses;
  if ($('voiceSpeed').options.length) $('voiceSpeed').value = String(voice.speed);
  $('voiceTrim').checked = voice.trimPauses;
  voice.scripts = new Map(data.scripts ?? []);
  voice.audio = new Map(data.audio ?? []);
  if ($('voiceVoice').options.length) $('voiceVoice').value = voice.voiceId;
  if ($('voiceStyleSel').options.length) $('voiceStyleSel').value = voice.styleId;
}

/** 음성이 아직 없거나 대본이 바뀐 장 수 */
export const missingVoices = () => needsVoice().length;

// 긴 쉼을 줄인 음성은 한 번만 계산해서 기억
const trimCache = new WeakMap();
function trimmed(samples, rate) {
  if (!trimCache.has(samples)) trimCache.set(samples, shortenPauses(samples, rate));
  return trimCache.get(samples);
}

/** 모션그래픽 릴스가 함께 쓰는 목소리 설정 */
export const voiceChoice = () => ({ voice: voice.voiceId, style: styleText(), speed: voice.speed });
export const trackOf = (a) => ({ samples: voice.trimPauses ? trimmed(a.samples, a.rate) : a.samples, rate: a.rate });

/** 장마다 { samples, rate } 또는 null (대본이 빈 장) */
export function voiceTracks() {
  return slides().map((sl) => {
    const s = statusOf(sl);
    if (!s.a) return null;
    return { samples: voice.trimPauses ? trimmed(s.a.samples, s.a.rate) : s.a.samples, rate: s.a.rate };
  });
}

// ── 화면 ───────────────────────────────────────

const LABELS = {
  empty: '읽을 글 없음',
  none: '음성 없음',
  stale: '글이 바뀜 · 다시 만들어야 함',
};

let player = null;
function play(a) {
  try {
    player?.stop();
    const ctx = new AudioContext();
    const buf = ctx.createBuffer(1, a.samples.length, a.rate);
    buf.copyToChannel(a.samples, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.onended = () => ctx.close();
    src.start();
    player = { stop: () => { try { src.stop(); } catch { /* 이미 끝남 */ } } };
  } catch {
    notify('이 브라우저에서 미리 듣기를 할 수 없습니다.', 'error');
  }
}

// ── 샘플 듣기: 미리 만들어 둔 파일(assets/voices)만 틀어서 비용 0원 ──

const SAMPLE_DIR = 'assets/voices/';
let samples = new Set(); // 있는 샘플 파일 이름
const sampleName = () => `${voice.voiceId}_${voice.styleId}.m4a`;

async function loadSampleList() {
  try {
    const res = await fetch(`${SAMPLE_DIR}index.json`, { cache: 'no-cache' });
    if (res.ok) samples = new Set(await res.json());
  } catch { /* 샘플 없음 */ }
  renderVoicePanel();
}

let sampleAudio = null;
const sampleCache = new Map(); // "파일|쉼줄이기" → 재생용 주소

/** Float32 소리 → WAV 파일 (16bit 모노) */
function toWav(samples, rate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o, t) => [...t].forEach((c, k) => v.setUint8(o + k, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let k = 0; k < samples.length; k++) v.setInt16(44 + k * 2, Math.max(-1, Math.min(1, samples[k])) * 0x7fff, true);
  return new Blob([buf], { type: 'audio/wav' });
}

/** 샘플 주소: 긴 쉼 줄이기가 켜져 있으면 실제 영상과 같게 쉼을 줄인 소리로 */
async function sampleUrl(name) {
  const key = `${name}|${voice.trimPauses}`;
  if (sampleCache.has(key)) return sampleCache.get(key);
  let url = SAMPLE_DIR + name;
  if (voice.trimPauses) {
    const data = await (await fetch(url)).arrayBuffer();
    const ctx = new OfflineAudioContext(1, 1, 48000);
    const decoded = await ctx.decodeAudioData(data);
    const pcm = decoded.getChannelData(0);
    url = URL.createObjectURL(toWav(shortenPauses(pcm, decoded.sampleRate), decoded.sampleRate));
  }
  sampleCache.set(key, url);
  return url;
}

async function playSample() {
  if (!samples.has(sampleName())) return;
  sampleAudio?.pause();
  try {
    sampleAudio = new Audio(await sampleUrl(sampleName()));
    // 샘플은 보통 속도 녹음 → 고른 말 빠르기로 재생 (목소리 높이는 유지)
    sampleAudio.preservesPitch = true;
    sampleAudio.playbackRate = voice.speed;
    await sampleAudio.play();
  } catch {
    notify('샘플을 재생할 수 없습니다.', 'error');
  }
}

function renderVoiceTags() {
  const l = VOICE_LABELS[voice.voiceId];
  $('voiceTags').replaceChildren(...(l?.tags ?? []).map((t) => {
    const s = document.createElement('span');
    s.className = 'voice-tag';
    s.textContent = t;
    return s;
  }));
}

function renderSampleButton() {
  const has = samples.has(sampleName());
  const btn = $('voiceSample');
  btn.hidden = !samples.size;
  btn.disabled = !has;
}

export function renderVoicePanel() {
  const on = voiceEnabled();
  $('voicePanel').hidden = !on;
  renderSampleButton();
  renderVoiceTags();
  if (!on) return;
  const list = slides();
  const wrap = $('voiceList');
  wrap.replaceChildren(...list.map((sl) => {
    const row = document.createElement('div');
    row.className = 'voice-row';
    const st = statusOf(sl);
    const label = sl.kind === 'cover' ? '#1 썸네일' : sl.kind === 'cta' ? `#${list.length} CTA` : `#${sl.index}`;
    let status = LABELS[st.state] ?? '';
    if (st.a) {
      const sec = (st.a.samples.length / st.a.rate).toFixed(1);
      status = st.state === 'check'
        ? `확인 필요 · 원문과 ${Math.round(st.a.score * 100)}% 일치 · ${sec}초`
        : `✓ ${sec}초`;
    }
    row.innerHTML = `
      <div class="voice-head"><b>${label}</b><span class="voice-status ${st.state}"></span>
        <button type="button" class="ghost icon voice-play" ${st.a ? '' : 'hidden'}>▶ 듣기</button>
        <button type="button" class="ghost icon voice-redo" ${st.a ? '' : 'hidden'}>다시 만들기</button>
        <button type="button" class="ghost icon voice-reset" ${voice.scripts.has(sl.slot.id) ? '' : 'hidden'}>카드 글자로</button>
      </div>
      <textarea rows="2" spellcheck="false" placeholder="비워두면 이 장은 읽지 않음"></textarea>`;
    row.querySelector('.voice-status').textContent = status;
    if (st.state === 'check') row.querySelector('.voice-status').title = `실제로 읽은 문장: ${st.a.transcript}`;
    const ta = row.querySelector('textarea');
    ta.value = scriptOf(sl);
    // 글 길이만큼 늘어남 (칸 안에 스크롤이 생기지 않게)
    const grow = () => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight + 2}px`; };
    ta.addEventListener('input', grow);
    requestAnimationFrame(grow);
    ta.addEventListener('change', () => {
      const v = ta.value.trim();
      if (v === defaultScript(sl)) voice.scripts.delete(sl.slot.id);
      else voice.scripts.set(sl.slot.id, v);
      touched();
      renderVoicePanel();
      changed();
    });
    row.querySelector('.voice-play').addEventListener('click', () => st.a && play(st.a));
    row.querySelector('.voice-redo').addEventListener('click', () => makeVoices([sl]));
    row.querySelector('.voice-reset').addEventListener('click', () => { voice.scripts.delete(sl.slot.id); renderVoicePanel(); });
    return row;
  }));
  const need = needsVoice();
  const btn = $('voiceMake');
  btn.disabled = voice.busy || !need.length;
  const usd = estimateUsd(need);
  btn.textContent = voice.busy ? '음성 만드는 중…'
    : need.length ? `음성 만들기 (${need.length}장 · 예상 약 ${formatKrw(usd)})` : '음성 준비 완료';
}

async function makeVoices(list = needsVoice()) {
  if (voice.busy || !list.length) return;
  if (!state.apiKey) return notify('설정에서 OpenAI API 키를 먼저 입력하세요.', 'error');
  voice.busy = true;
  $('voiceError').hidden = true;
  renderVoicePanel();
  let spent = 0;
  try {
    for (const sl of list) {
      const text = scriptOf(sl);
      if (!text) continue;
      const res = await speak({
        apiKey: state.apiKey, model: VOICE_MODEL.id, text, voice: voice.voiceId, style: styleText(), speed: voice.speed,
      });
      if (!res.samples.length) throw new Error('받은 음성이 비어 있습니다.');
      const usd = usdFromUsage(res.usage);
      if (usd != null) { addSpend(usd); spent += usd; }
      voice.audio.set(sl.slot.id, {
        key: keyOf(sl), samples: res.samples, rate: res.rate, transcript: res.transcript,
        score: res.transcript ? sameness(text, res.transcript) : 1, usd,
      });
      touched();
      renderVoicePanel();
    }
  } catch (e) {
    $('voiceError').textContent = e?.message || String(e);
    $('voiceError').hidden = false;
  } finally {
    voice.busy = false;
    updateActions();
    renderVoicePanel();
    changed();
    if (spent) notify(`음성을 만들었습니다 · 실사용 ${formatUsd(spent)} (${formatKrw(spent)})`);
  }
}

export function initVoice(onChange) {
  changed = onChange;
  // 목록에는 이름만, 고른 목소리의 꼬리표는 아래에 작게 표시
  $('voiceVoice').innerHTML = VOICES.map((v) => `<option value="${v}">${VOICE_LABELS[v]?.name ?? v}</option>`).join('');
  $('voiceStyleSel').innerHTML = VOICE_STYLES.map((s) => `<option value="${s.id}">${s.label}</option>`).join('');
  $('voiceStyleSel').value = voice.styleId;
  $('voiceStyleSel').addEventListener('change', () => {
    voice.styleId = $('voiceStyleSel').value;
    touched();
    renderVoicePanel();
  });
  $('voiceSample').addEventListener('click', playSample);
  $('voiceSpeed').innerHTML = [[1, '보통'], [1.1, '조금 빠르게 (1.1배)'], [1.2, '빠르게 (1.2배)'], [1.3, '아주 빠르게 (1.3배)']]
    .map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  $('voiceSpeed').value = String(voice.speed);
  $('voiceSpeed').addEventListener('change', () => {
    voice.speed = Number($('voiceSpeed').value) || 1;
    touched();
    renderVoicePanel();
    changed();
  });
  $('voiceTrim').checked = voice.trimPauses;
  $('voiceTrim').addEventListener('change', () => {
    voice.trimPauses = $('voiceTrim').checked;
    touched();
    changed();
  });
  loadSampleList();
  $('voiceVoice').value = voice.voiceId;
  $('reelsVoice').addEventListener('change', () => { renderVoicePanel(); onChange(); });
  $('voiceVoice').addEventListener('change', () => { voice.voiceId = $('voiceVoice').value; touched(); renderVoicePanel(); });
  $('voiceMake').addEventListener('click', () => makeVoices());
}
