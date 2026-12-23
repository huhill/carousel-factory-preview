// 작업 보관: 브라우저 저장소(IndexedDB)에 이미지·사진·스티커·음성까지 저장
//  - 지금 작업은 자동 보관 → 새로고침하거나 창을 닫아도 그대로
//  - 세트 보관함: 이름 붙여 저장하고 나중에 다시 열기·복제·삭제
//  - 같은 이미지는 한 번만 저장 (여러 세트가 같은 그림을 써도 한 벌)
//  - 이 브라우저에만 남음. 브라우저의 사이트 데이터를 지우면 함께 사라짐

import { isPixel, markPixel } from './pixel.js?v=20261223150213';
import { photoNote, setPhotoNote } from './photo-note.js?v=20261223150213';
import { loadImage } from './render.js?v=20261223150213';
import { DRAFT_KEY, draftData, state, store, touchListeners } from './app-state.js?v=20261223150213';
import { motionData, restoreMotion } from './motion-state.js?v=20261223150213';
import { restoreVoice, voiceData } from './app-voice.js?v=20261223150213';

const DB_NAME = new URLSearchParams(location.search).has('selftest') ? 'cardnews-selftest' : 'cardnews';
const WORK_DELAY = 1500;

// ── IndexedDB ────────────────────────────────

let dbPromise = null;
function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      d.createObjectStore('blobs');
      d.createObjectStore('sets', { keyPath: 'id' });
      d.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function run(storeName, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(storeName, mode);
    const result = fn(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(result instanceof IDBRequest ? result.result : result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('저장 공간이 부족하거나 저장이 막혔습니다.'));
  });
}
const get = (s, key) => run(s, 'readonly', (os) => os.get(key));
const put = (s, value, key) => run(s, 'readwrite', (os) => (key === undefined ? os.put(value) : os.put(value, key)));
const del = (s, key) => run(s, 'readwrite', (os) => os.delete(key));
const keys = (s) => run(s, 'readonly', (os) => os.getAllKeys());
const all = (s) => run(s, 'readonly', (os) => os.getAll());

// ── 이미지·음성 ↔ 저장 번호 ─────────────────────

const mediaIds = new WeakMap(); // 이미지/음성 객체 → 저장 번호
let stored = new Set();         // 이미 저장된 번호
const newId = () => `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

async function saveMedia(obj, toBlob) {
  if (!obj) return null;
  let id = mediaIds.get(obj);
  if (!id) { id = newId(); mediaIds.set(obj, id); }
  if (!stored.has(id)) {
    await put('blobs', await toBlob(obj), id);
    stored.add(id);
  }
  return id;
}
const imageBlob = async (img) => (await fetch(img.src)).blob();
const saveImage = (img) => saveMedia(img, imageBlob);
const saveAudio = (a) => saveMedia(a.samples, (samples) => new Blob([samples.buffer]));

async function loadImageById(id) {
  if (!id) return null;
  const blob = await get('blobs', id);
  if (!blob) return null;
  const img = await loadImage(URL.createObjectURL(blob));
  mediaIds.set(img, id);
  return img;
}
async function loadAudioById(id) {
  const blob = id ? await get('blobs', id) : null;
  if (!blob) return null;
  const samples = new Float32Array(await blob.arrayBuffer());
  mediaIds.set(samples, id);
  return samples;
}

// ── 작업 ↔ 저장 형태 ────────────────────────────

/** 장의 자리 이름 (본문은 순서): cover, cta, b0, b1 … */
const slotKey = (slot) => (slot === state.cover ? 'cover' : slot === state.ctaSlot ? 'cta' : `b${state.bodies.indexOf(slot)}`);
const slotByKey = (key) => (key === 'cover' ? state.cover : key === 'cta' ? state.ctaSlot : state.bodies[Number(key.slice(1))]);
const slotById = (id) => [state.cover, state.ctaSlot, ...state.bodies].find((s) => s.id === id);

async function slotMedia(s) {
  return {
    image: await saveImage(s.image),
    source: s.source,
    isBase: Boolean(s.isBase),
    aiAt: s.aiAt ?? 0,
    photoNote: photoNote(s.image),
    pixel: isPixel(s.image),
    focus: { ...s.focus },
    stickers: await Promise.all((s.stickers ?? []).map(async (st) => ({ ...st, image: await saveImage(st.image) }))),
  };
}

/**
 * 타이포그래피 글자 그림은 번호가 아니라 파일째 작업 안에 넣어 보관.
 * 정식·프리뷰가 저장소를 같이 쓰는데, 이 기능을 모르는 예전 판이 '안 쓰는 그림'으로 보고 지우지 않게
 */
const letterFiles = new WeakMap();
async function saveLettering(img) {
  if (!img) return null;
  if (!letterFiles.has(img)) letterFiles.set(img, { id: newId(), blob: await imageBlob(img) });
  return letterFiles.get(img);
}
async function loadLettering(file) {
  if (!file?.blob) return null;
  const img = await loadImage(URL.createObjectURL(file.blob));
  letterFiles.set(img, file);
  return img;
}

/** 모션그래픽 릴스: 장면표 + 소품 시트·배경 + 음성 (없으면 null) */
async function captureMotion() {
  const m = motionData();
  if (!m.script) return null;
  return {
    script: m.script,
    source: m.source,
    basis: m.basis,
    origin: m.origin,
    images: Object.fromEntries(await Promise.all(Object.entries(m.images).map(async ([k, img]) => [k, await saveImage(img)]))),
    audio: await Promise.all([...m.audio].map(async ([key, a]) => [key, { rate: a.rate, score: a.score, samples: await saveAudio(a) }])),
  };
}

async function applyMotion(m) {
  if (!m?.script) return;
  const images = {};
  for (const [k, id] of Object.entries(m.images ?? {})) images[k] = await loadImageById(id);
  const audio = [];
  for (const [key, a] of m.audio ?? []) {
    const samples = await loadAudioById(a.samples);
    if (samples) audio.push([key, { ...a, samples }]);
  }
  restoreMotion({ script: m.script, source: m.source, basis: m.basis, origin: m.origin, images, audio });
}

/** 지금 작업 → 저장 형태 (이미지·음성은 번호만) */
export async function captureWork() {
  const v = voiceData();
  const audio = [];
  for (const [slotId, a] of v.audio) {
    const slot = slotById(slotId);
    if (!slot) continue;
    const { samples, ...rest } = a;
    audio.push([slotKey(slot), { ...rest, samples: await saveAudio(a) }]);
  }
  return {
    draft: draftData(),
    cover: { ...await slotMedia(state.cover), lettering: await saveLettering(state.cover.lettering) },
    cta: await slotMedia(state.ctaSlot),
    bodies: await Promise.all(state.bodies.map(slotMedia)),
    voice: {
      voiceId: v.voiceId,
      styleId: v.styleId,
      speed: v.speed,
      trimPauses: v.trimPauses,
      scripts: v.scripts.map(([id, text]) => [slotById(id) ? slotKey(slotById(id)) : null, text]).filter(([k]) => k),
      audio,
    },
    motion: await captureMotion(),
    setId: currentSetId,
  };
}

async function applySlot(slot, m) {
  if (!slot || !m) return;
  slot.image = await loadImageById(m.image);
  slot.source = slot.image ? m.source : null;
  slot.isBase = Boolean(slot.image && m.isBase);
  slot.aiAt = m.aiAt ?? 0;
  setPhotoNote(slot.image, m.photoNote);
  if (m.pixel) markPixel(slot.image);
  slot.focus = { x: 0.5, y: 0.5, zoom: 1, ...m.focus };
  slot.status = slot.image ? 'done' : 'idle';
  slot.stickers = (await Promise.all((m.stickers ?? []).map(async (st) => {
    const image = await loadImageById(st.image);
    return image ? { ...st, image } : null;
  }))).filter(Boolean);
}

/** 저장 형태 → 지금 작업에 이미지·스티커·음성 입히기 (글은 이미 불러온 상태) */
async function applyWork(work) {
  if (!work) return;
  await applySlot(state.cover, work.cover);
  state.cover.lettering = await loadLettering(work.cover?.lettering);
  await applySlot(state.ctaSlot, work.cta);
  const n = Math.min(state.bodies.length, work.bodies?.length ?? 0);
  for (let i = 0; i < n; i++) await applySlot(state.bodies[i], work.bodies[i]);
  const v = work.voice;
  if (v) {
    const audio = [];
    for (const [key, a] of v.audio ?? []) {
      const slot = slotByKey(key);
      const samples = slot ? await loadAudioById(a.samples) : null;
      if (samples) audio.push([slot.id, { ...a, samples }]);
    }
    restoreVoice({
      voiceId: v.voiceId,
      styleId: v.styleId,
      speed: v.speed,
      trimPauses: v.trimPauses,
      scripts: (v.scripts ?? []).map(([key, text]) => [slotByKey(key)?.id, text]).filter(([id]) => id),
      audio,
    });
  }
  await applyMotion(work.motion);
  currentSetId = work.setId ?? null;
}

// ── 자동 보관 ─────────────────────────────────

let currentSetId = null;
let workTimer = null;
let lastWorkKey = '';

async function saveWorkNow() {
  try {
    const work = await captureWork();
    const key = JSON.stringify(work);
    if (key === lastWorkKey) return;
    await put('meta', work, 'work');
    lastWorkKey = key;
    onWorkSaved?.();
  } catch (e) {
    console.warn('작업 자동 보관 실패', e);
  }
}
const scheduleWorkSave = () => { clearTimeout(workTimer); workTimer = setTimeout(saveWorkNow, WORK_DELAY); };
let onWorkSaved = null;
export const setOnWorkSaved = (fn) => { onWorkSaved = fn; };

/** 시작할 때: 지난번 작업의 이미지·음성 되살리고 자동 보관 시작 */
export async function initStorage() {
  if (!('indexedDB' in window)) return;
  try {
    stored = new Set(await keys('blobs'));
    const work = await get('meta', 'work');
    // 글(draft)과 맞지 않는 오래된 보관본이면 이미지는 건너뜀
    if (work && work.bodies?.length === state.bodies.length) await applyWork(work);
    else if (work) currentSetId = work.setId ?? null;
    lastWorkKey = JSON.stringify(await captureWork());
    cleanup();
  } catch (e) {
    console.warn('보관된 작업을 불러오지 못했습니다', e);
  }
  touchListeners.add(scheduleWorkSave);
}

// ── 세트 보관함 ───────────────────────────────

export const currentSet = () => currentSetId;
export const listSets = async () => (await all('sets')).sort((a, b) => b.savedAt - a.savedAt);

/** 지금 작업을 세트로 저장 (id 가 있으면 덮어쓰기) */
export async function saveSet({ id = null, name, thumb }) {
  clearTimeout(workTimer);
  const prev = id ? await get('sets', id) : null;
  const work = await captureWork();
  const set = {
    id: id ?? newId(),
    name: name || prev?.name || '이름 없는 세트',
    savedAt: Date.now(),
    count: state.bodies.length + 2,
    thumb,
    work: { ...work, setId: null },
  };
  await put('sets', set);
  currentSetId = set.id;
  await saveWorkNow();
  navigator.storage?.persist?.().catch(() => {});
  return set;
}

/** 저장된 세트를 열기: 글·설정과 이미지 보관본을 바꾼 뒤 새로고침 */
export async function openSet(id) {
  const set = await get('sets', id);
  if (!set) throw new Error('세트를 찾을 수 없습니다.');
  clearTimeout(workTimer);
  touchListeners.delete(scheduleWorkSave);
  await put('meta', { ...set.work, setId: set.id }, 'work');
  store.set(DRAFT_KEY, JSON.stringify(set.work.draft));
  endReview();
  location.reload();
}

// ── 자동 제작 원고 검수 ─────────────────────────

const REVIEW_KEY = 'cardnews.review';
/** 지금 편집기에 열린 검수 중 원고의 자동 제작 작업 id (없으면 null) */
export const reviewJobId = () => store.get(REVIEW_KEY) || null;
export const endReview = () => store.del(REVIEW_KEY);

/** 승인 대기 원고를 편집기로 열기 (그림 없이 글·설정만). 세트 열기처럼 새로고침 */
export async function openReview(job) {
  clearTimeout(workTimer);
  touchListeners.delete(scheduleWorkSave);
  await put('meta', { draft: job.draft, setId: null }, 'work');
  store.set(DRAFT_KEY, JSON.stringify(job.draft));
  store.set(REVIEW_KEY, job.id);
  location.reload();
}

/** 빈 새 세트로 시작 */
export async function startNewSet() {
  clearTimeout(workTimer);
  touchListeners.delete(scheduleWorkSave);
  await del('meta', 'work');
  store.del(DRAFT_KEY);
  endReview();
  location.reload();
}

export async function duplicateSet(id) {
  const set = await get('sets', id);
  if (!set) return null;
  const copy = { ...set, id: newId(), name: `${set.name} 사본`, savedAt: Date.now() };
  await put('sets', copy);
  return copy;
}

export async function renameSet(id, name) {
  const set = await get('sets', id);
  if (!set) return;
  await put('sets', { ...set, name });
}

export async function deleteSet(id) {
  await del('sets', id);
  if (currentSetId === id) { currentSetId = null; await saveWorkNow(); }
  await cleanup();
}

/** 작업 하나가 쓰는 이미지·음성 저장 번호를 모두 used 에 넣음 */
function markMedia(work, used) {
  if (!work) return;
  for (const m of [work.cover, work.cta, ...(work.bodies ?? [])]) {
    if (!m) continue;
    if (m.image) used.add(m.image);
    for (const st of m.stickers ?? []) if (st.image) used.add(st.image);
  }
  for (const [, a] of work.voice?.audio ?? []) if (a.samples) used.add(a.samples);
  for (const id of Object.values(work.motion?.images ?? {})) if (id) used.add(id);
  for (const [, a] of work.motion?.audio ?? []) if (a.samples) used.add(a.samples);
}

/** 어디에서도 쓰지 않는 이미지·음성 지우기 */
async function cleanup() {
  try {
    const used = new Set();
    const mark = (work) => markMedia(work, used);
    mark(await get('meta', 'work'));
    for (const s of await all('sets')) mark(s.work);
    for (const id of await keys('blobs')) {
      if (!used.has(id)) { await del('blobs', id); stored.delete(id); }
    }
  } catch (e) {
    console.warn('정리 실패', e);
  }
}

// ── 세트 파일 주고받기 (다른 브라우저로 옮기기) ───────────
// .cardset = ZIP: set.json(글·설정·번호) + media/번호(이미지·음성) + letter(썸네일 글자 그림) + logo.png(있으면)
// set.json 의 set.work.draft = 최종본, draft.origin = 원문 + AI 기초본 (원문으로 만든 세트만)
// set.work.motion.script = 모션그래픽 릴스 대본 최종본, motion.origin = AI 가 처음 쓴 대본
// API 키·사용 금액 기록은 넣지 않음

const SET_FORMAT = 'cardnews-set';
const MEDIA_ID = /^m[a-z0-9]{4,40}$/;

/** 저장된 세트 → .cardset 파일 (logo: 로고 data URL 또는 null) */
export async function exportSetFile(id, logo = null) {
  const set = await get('sets', id);
  if (!set) throw new Error('세트를 찾을 수 없습니다.');
  return packSet(set, logo);
}

/** 지금 작업(보관함에 저장하지 않았어도) → .cardset 파일. 열려 있는 세트가 있으면 그 이름으로 */
export async function exportWorkFile({ name, thumb, logo = null }) {
  const work = await captureWork();
  const cur = currentSetId ? await get('sets', currentSetId) : null;
  return packSet({ name: cur?.name || name, count: (work.bodies?.length ?? 0) + 2, thumb, work: { ...work, setId: null } }, logo);
}

async function packSet(set, logo) {
  const zip = new window.JSZip();
  const used = new Set();
  markMedia(set.work, used);
  const media = {};
  for (const mid of used) {
    const blob = await get('blobs', mid);
    if (!blob) continue;
    zip.file(`media/${mid}`, blob);
    media[mid] = blob.type || '';
  }
  const work = structuredClone(set.work);
  const letter = work.cover?.lettering;
  if (letter?.blob) {
    zip.file('letter', letter.blob);
    work.cover.lettering = { id: letter.id, type: letter.blob.type || 'image/png' };
  }
  if (logo) zip.file('logo.png', (await fetch(logo)).blob());
  zip.file('set.json', JSON.stringify({
    format: SET_FORMAT, version: 1, exportedAt: Date.now(),
    set: { name: set.name, count: set.count, thumb: set.thumb, work }, media,
  }));
  return zip.generateAsync({ type: 'blob', compression: 'STORE' });
}

const blobOf = async (zip, path, type) => {
  const f = zip.file(path);
  return f ? new Blob([await f.async('arraybuffer')], { type }) : null;
};

/** 세트마다 쓰는 용량(바이트). Map(세트 번호 → 크기). 여러 세트가 같이 쓰는 그림은 각각에 더함 */
export async function setSizes(sets) {
  const known = new Map();
  const sizeOf = async (mid) => {
    if (!known.has(mid)) known.set(mid, (await get('blobs', mid))?.size ?? 0);
    return known.get(mid);
  };
  const out = new Map();
  for (const set of sets) {
    const used = new Set();
    markMedia(set.work, used);
    let sum = set.work?.cover?.lettering?.blob?.size ?? 0;
    for (const mid of used) sum += await sizeOf(mid);
    out.set(set.id, sum);
  }
  return out;
}

/** .cardset 파일(또는 그 파일이 든 카드뉴스 ZIP) → 새 세트로 추가. { set, logo } (logo: 파일에 든 로고 data URL 또는 null) */
export async function importSetFile(file) {
  let zip;
  try { zip = await window.JSZip.loadAsync(file); } catch { throw new Error('세트 파일이 아니거나 손상됐습니다.'); }
  // 'ZIP 다운로드'로 받은 파일이면 안에 든 .cardset 을 꺼내 씀
  if (!zip.file('set.json')) {
    const inner = zip.file(/\.cardset$/i)[0];
    if (!inner) throw new Error('안에 세트 파일(.cardset)이 없습니다. 예전에 받은 ZIP은 가져올 수 없어요.');
    try { zip = await window.JSZip.loadAsync(await inner.async('arraybuffer')); } catch { throw new Error('ZIP 안의 세트 파일이 손상됐습니다.'); }
  }
  let data;
  try { data = JSON.parse(await zip.file('set.json').async('string')); } catch { throw new Error('세트 파일이 아니거나 손상됐습니다.'); }
  if (data?.format !== SET_FORMAT || !data.set?.work) throw new Error('카드뉴스 공장 세트 파일이 아닙니다.');
  if (data.version > 1) throw new Error('더 새 판에서 만든 파일입니다. 앱을 새로고침한 뒤 다시 해 보세요.');
  const work = data.set.work;
  // 이미지·음성: 이미 같은 번호가 있으면 그대로 둠(같은 그림) → 기존 세트를 덮어쓰지 않음
  const have = new Set(await keys('blobs'));
  const used = new Set();
  markMedia(work, used);
  for (const mid of used) {
    if (!MEDIA_ID.test(mid) || have.has(mid)) continue;
    const blob = await blobOf(zip, `media/${mid}`, String(data.media?.[mid] ?? ''));
    if (blob) { await put('blobs', blob, mid); stored.add(mid); }
  }
  const letter = work.cover?.lettering;
  if (letter) {
    const blob = await blobOf(zip, 'letter', String(letter.type || 'image/png'));
    work.cover.lettering = blob ? { id: newId(), blob } : null;
  }
  const names = new Set((await all('sets')).map((x) => x.name));
  const base = String(data.set.name || '가져온 세트').slice(0, 60);
  let name = base;
  for (let n = 1; names.has(name); n++) name = `${base} (가져옴${n > 1 ? ` ${n}` : ''})`;
  const thumb = typeof data.set.thumb === 'string' && data.set.thumb.startsWith('data:image/') ? data.set.thumb : '';
  const set = {
    id: newId(), name, savedAt: Date.now(),
    count: Number(data.set.count) || (work.bodies?.length ?? 0) + 2,
    thumb, work: { ...work, setId: null },
  };
  await put('sets', set);
  navigator.storage?.persist?.().catch(() => {});
  let logo = null;
  const lf = await blobOf(zip, 'logo.png', 'image/png');
  if (lf) logo = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.onerror = () => r(null); fr.readAsDataURL(lf); });
  return { set, logo };
}

// ── 자동 제작 작업 ─────────────────────────────
// meta 저장소에 'auto:번호'로 보관 (정식·프리뷰가 같은 저장소를 쓰므로 저장소 버전은 올리지 않음)

const JOB = 'auto:';
const jobRange = () => IDBKeyRange.bound(JOB, `${JOB}\uffff`);
export const listJobs = async () => (await run('meta', 'readonly', (os) => os.getAll(jobRange()))).sort((a, b) => b.createdAt - a.createdAt);
export const getJob = (id) => get('meta', JOB + id);
export const saveJob = (job) => put('meta', job, JOB + job.id);
export const deleteJob = (id) => del('meta', JOB + id);

/** 완성된 세트를 보관함에 추가. 그림·세트·작업 기록을 한 번에 저장해서 중간에 끊겨도 어긋나지 않음 */
export async function addFinishedSet(set, blobs, job) {
  const d = await db();
  await new Promise((resolve, reject) => {
    const tx = d.transaction(['blobs', 'sets', 'meta'], 'readwrite');
    for (const [id, blob] of blobs) tx.objectStore('blobs').put(blob, id);
    tx.objectStore('sets').put(set);
    tx.objectStore('meta').put(job, JOB + job.id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('저장 공간이 부족하거나 저장이 막혔습니다.'));
  });
  for (const id of blobs.keys()) stored.add(id);
}

/** 사용 중인 저장 공간 (MB, 알 수 없으면 null) */
export async function storageUsage() {
  try {
    const est = await navigator.storage?.estimate?.();
    return est?.usage != null ? est.usage / 1048576 : null;
  } catch {
    return null;
  }
}
