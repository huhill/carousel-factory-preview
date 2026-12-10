// 작업 보관: 브라우저 저장소(IndexedDB)에 이미지·사진·스티커·음성까지 저장
//  - 지금 작업은 자동 보관 → 새로고침하거나 창을 닫아도 그대로
//  - 세트 보관함: 이름 붙여 저장하고 나중에 다시 열기·복제·삭제
//  - 같은 이미지는 한 번만 저장 (여러 세트가 같은 그림을 써도 한 벌)
//  - 이 브라우저에만 남음. 브라우저의 사이트 데이터를 지우면 함께 사라짐

import { isPixel, markPixel } from './pixel.js?v=20261210112943';
import { photoNote, setPhotoNote } from './photo-note.js?v=20261210112943';
import { loadImage } from './render.js?v=20261210112943';
import { DRAFT_KEY, draftData, state, store, touchListeners } from './app-state.js?v=20261210112943';
import { restoreVoice, voiceData } from './app-voice.js?v=20261210112943';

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
    cover: await slotMedia(state.cover),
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
  location.reload();
}

/** 빈 새 세트로 시작 */
export async function startNewSet() {
  clearTimeout(workTimer);
  touchListeners.delete(scheduleWorkSave);
  await del('meta', 'work');
  store.del(DRAFT_KEY);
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

/** 어디에서도 쓰지 않는 이미지·음성 지우기 */
async function cleanup() {
  try {
    const used = new Set();
    const mark = (work) => {
      if (!work) return;
      for (const m of [work.cover, work.cta, ...(work.bodies ?? [])]) {
        if (!m) continue;
        if (m.image) used.add(m.image);
        for (const st of m.stickers ?? []) if (st.image) used.add(st.image);
      }
      for (const [, a] of work.voice?.audio ?? []) if (a.samples) used.add(a.samples);
    };
    mark(await get('meta', 'work'));
    for (const s of await all('sets')) mark(s.work);
    for (const id of await keys('blobs')) {
      if (!used.has(id)) { await del('blobs', id); stored.delete(id); }
    }
  } catch (e) {
    console.warn('정리 실패', e);
  }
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
