// 자동 제작 화면: 원문 여러 개 → 세트마다 글은 바로, 그림은 배치(반값)로 맡기고, 완성되면 보관함에 넣습니다.

import { COVER_LAYOUTS, IMAGE_STYLES, MAX_BODY_COUNT } from './config.js?v=20261224160152';
import { TONES } from './compose.js?v=20261224160152';
import { formatKrw } from './pricing.js?v=20261224160152';
import { cancelBatch } from './providers/openai-batch.js?v=20261224160152';
import { $, draftData, saveDraft, state, store } from './app-state.js?v=20261224160152';
import { notify } from './app-ui.js?v=20261224160152';
import { toggleSettings } from './app-settings.js?v=20261224160152';
import { updateActions } from './app-generate.js?v=20261224160152';
import { deleteJob, endReview, getJob, listJobs, openReview, openSet, reviewJobId, saveJob } from './app-storage.js?v=20261224160152';
import { approveJob, checkJob, estimateSet, startJob } from './auto-job.js?v=20261224160152';
import { cleanLinks, emptyLinks, hasChoice, pickedModern, renderPicker } from './modern-picker.js?v=20261224160152';

const MAX_SOURCES = 10;
const MIN_LENGTH = 30;
const PARALLEL = 2;        // 글을 동시에 만드는 수
const CHECK_EVERY = 60000; // 그림이 다 됐는지 확인하는 간격 (무료)
const SOURCES_KEY = 'cardnews.auto.sources';

let sources = []; // { text, count, tone, cover, style, modern, links(요즘 이야기 고르기 상태) }
let jobs = [];
const running = new Set(); // 이 창에서 처리 중인 작업

// 같은 작업을 두 창에서 동시에 처리하지 않게 잠금
const lockName = (id) => `cardnews-auto-${id}`;
const withLock = (id, fn) => (navigator.locks
  ? navigator.locks.request(lockName(id), { ifAvailable: true }, (lock) => (lock ? fn() : null)) : fn());
async function lockedIds() {
  const held = navigator.locks ? (await navigator.locks.query()).held : [];
  return new Set(held.map((l) => l.name));
}

// ── 원문 입력 (원문마다 설정 따로) ─────────────

let options = {}; // 설정 칸별 <option> 목록

/** 새 원문 칸의 설정: 바로 위 칸을 따르고, 첫 칸은 지금 설정 */
function defaults(prev) {
  if (prev) return { count: prev.count, tone: prev.tone, cover: prev.cover, style: prev.style, modern: prev.modern };
  return {
    modern: false,
    count: 'auto',
    tone: TONES[0].id,
    cover: state.cover.layout,
    style: (IMAGE_STYLES.find((st) => st.id === state.settings.imageStyle) ?? IMAGE_STYLES[0]).id,
  };
}
const blank = (prev) => ({ text: '', ...defaults(prev) });
const valid = (list, id, fallback) => (list.some((o) => o.id === id) ? id : fallback);
function clean(src) {
  const d = defaults();
  return {
    text: typeof src.text === 'string' ? src.text : '',
    modern: src.modern === true,
    links: cleanLinks(src.links),
    count: src.count === 'auto' || (Number(src.count) >= 2 && Number(src.count) <= MAX_BODY_COUNT) ? String(src.count) : 'auto',
    tone: valid(TONES, src.tone, d.tone),
    cover: valid(COVER_LAYOUTS.filter((l) => !l.hidden), src.cover, d.cover),
    style: valid(IMAGE_STYLES, src.style, d.style),
  };
}

const saveSources = () => store.set(SOURCES_KEY, JSON.stringify(sources));
const isReady = (src) => [...src.text.trim()].length >= MIN_LENGTH;
const ready = () => sources.filter(isReady);
const bodyCount = (src) => (src.count === 'auto' ? 5 : Number(src.count));

const FIELDS = [
  ['count', '본문 장 수'],
  ['cover', '썸네일 형식'],
  ['tone', '말투'],
  ['style', '그림체'],
];

function renderSources() {
  $('autoSources').replaceChildren(...sources.map((src, i) => {
    const row = document.createElement('div');
    row.className = 'auto-source';
    row.innerHTML = `<textarea rows="4" aria-label="원문 ${i + 1}" placeholder="원문 ${i + 1} (세트 하나)"></textarea>
      <div class="auto-opts">${FIELDS.map(([key, label]) => `<label class="field"><span>${label}</span><select data-key="${key}" aria-label="원문 ${i + 1} ${label}">${options[key]}</select></label>`).join('')}
        <label class="check auto-modern"><input type="checkbox"> 요즘 이야기로 시작</label></div>
      <button type="button" class="ghost icon" aria-label="원문 ${i + 1} 빼기">✕</button>
      <div class="auto-modern-box" hidden></div>`;
    const area = row.querySelector('textarea');
    area.value = src.text;
    const box = row.querySelector('.auto-modern-box');
    // 요즘 이야기: 체크하면 고르기 화면(AI 후보 찾기 · 직접 입력)
    const renderModern = () => {
      box.hidden = !src.modern;
      if (!src.modern) return box.replaceChildren();
      src.links ??= emptyLinks();
      const host = document.createElement('div');
      host.className = 'modern-links';
      box.replaceChildren(host);
      renderPicker(host, src.links, {
        name: `autoLink${i}`, source: () => src.text, apiKey: () => state.apiKey,
        notReady: () => (isReady(src) ? '' : '원문을 먼저 충분히 적어 주세요.'),
        onChange: saveSources, onSpend: updateActions, // 누적 비용 표시
      });
    };
    renderModern();
    area.addEventListener('input', () => {
      src.text = area.value;
      if (hasChoice(src.links)) { src.links = emptyLinks(src.links.hint); renderModern(); } // 원문이 바뀌면 후보도 다시 (적어 둔 방향은 남김)
      saveSources();
      renderCost();
    });
    for (const sel of row.querySelectorAll('select')) {
      sel.value = src[sel.dataset.key];
      sel.addEventListener('change', () => { src[sel.dataset.key] = sel.value; saveSources(); renderCost(); });
    }
    const modern = row.querySelector('.auto-modern input');
    modern.checked = src.modern;
    modern.addEventListener('change', () => { src.modern = modern.checked; saveSources(); renderModern(); });
    const remove = row.querySelector('button');
    remove.hidden = sources.length === 1;
    remove.addEventListener('click', () => {
      if (src.text.trim() && !confirm('이 원문을 뺄까요?')) return;
      sources.splice(i, 1);
      saveSources();
      renderSources();
    });
    return row;
  }));
  $('autoAdd').disabled = sources.length >= MAX_SOURCES;
  renderCost();
}

/** 지금 설정에 원문 칸에서 고른 값을 얹은 세트 바탕. 지금 작업의 글·출처·도서 CTA 는 가져오지 않음 */
function baseDraft(src) {
  const draft = JSON.parse(JSON.stringify(draftData()));
  draft.settings.imageStyle = src.style;
  return {
    ...draft, origin: null, coverLayout: src.cover, coverSeed: 0, coverPhotoColor: false, coverCredit: '', coverCreditMark: true, coverSubtitle: '', coverTypo: null, ctaLayout: 'logo',
  };
}

function renderCost() {
  const list = ready();
  const costs = list.map((src) => estimateSet(baseDraft(src), bodyCount(src)));
  const short = sources.filter((s) => s.text.trim() && !isReady(s)).length;
  let text = '원문을 30자 이상 넣으면 예상 비용을 보여줘요';
  if (costs.some((c) => c == null)) text = '예상 비용은 첫 생성 후 표시';
  else if (costs.length) text = `${costs.length}세트 약 ${formatKrw(costs.reduce((a, c) => a + c, 0))}`;
  const note = document.createElement('small');
  note.className = 'auto-cost-note';
  note.textContent = '(본문 5장 기준)';
  $('autoCost').replaceChildren(text, ...(costs.length && !costs.some((c) => c == null) && list.some((s) => s.count === 'auto') ? [' ', note] : []),
    short ? ` · ${MIN_LENGTH}자보다 짧은 원문 ${short}개는 빼고 시작해요` : '');
  $('autoRun').disabled = !list.length;
  $('autoRun').textContent = list.length ? `${list.length}세트 만들기 시작` : '만들기 시작';
}

function needsKey() {
  if (state.apiKey) return false;
  $('autoDialog').close();
  toggleSettings(true);
  $('apiKey').focus();
  notify('OpenAI API 키를 먼저 입력하세요.', 'error');
  return true;
}

async function start() {
  if (needsKey()) return;
  const list = ready();
  const unpicked = list.filter((s) => s.modern && !hasChoice(s.links)).length;
  if (unpicked) return notify(`요즘 이야기로 시작하는 원문 ${unpicked}개는 'AI 후보 찾기'나 '직접 입력'으로 먼저 골라 주세요. 요즘 이야기 없이 만들려면 체크를 풀어 주세요.`, 'error');
  if (!list.length || !confirm(`${$('autoCost').textContent}\n\n글이 완성되면 '원고 승인 대기'로 멈춥니다. 원고를 열어 확인하고 승인한 세트만 그림을 맡겨요. 시작할까요?`)) return;
  const now = Date.now();
  const added = list.map((src, i) => {
    const source = src.text.trim();
    return {
      id: `${now.toString(36)}${i}`,
      createdAt: now + i,
      name: source.replace(/\s+/g, ' ').slice(0, 30),
      status: 'queued',
      source,
      count: src.count,
      tone: src.tone,
      modern: src.modern ? pickedModern(src.links) : null,
      base: { ...baseDraft(src), coverSeed: i }, // 콜라주 썸네일은 세트마다 다른 모양
      attempt: 1,
      sent: false,
      needsReview: true, // 원고 승인 전에는 그림을 맡기지 않음
      error: '',
    };
  });
  $('autoRun').disabled = true;
  try {
    for (const job of added) await saveJob(job);
  } catch (e) {
    renderCost();
    return notify(`작업을 저장하지 못해 시작하지 않았습니다: ${e?.message || e}`, 'error');
  }
  navigator.storage?.persist?.().catch(() => {});
  // 시작한 원문만 비우고, 너무 짧은 원문은 남김 (마지막 설정은 빈 칸에 이어감)
  const last = sources[sources.length - 1];
  sources = sources.filter((s) => s.text.trim() && !list.includes(s));
  if (!sources.length) sources = [blank(last)];
  saveSources();
  renderSources();
  await run(added.map((job) => job.id));
}

// ── 처리 ──────────────────────────────────────

/** 글 만들기 + 그림 맡기기 (몇 개씩 동시에). 이때는 창을 닫으면 멈춤 */
async function run(ids) {
  const queue = ids.filter((id) => !running.has(id));
  queue.forEach((id) => running.add(id));
  await refresh();
  const worker = async () => {
    while (queue.length) {
      const id = queue.shift();
      try {
        await withLock(id, async () => {
          const job = await getJob(id); // 다른 창에서 이미 처리했을 수 있어 다시 읽음
          if (job && ['queued', 'submitting', 'failed'].includes(job.status)) await startJob(job, state.apiKey, refresh);
        });
      } catch (e) {
        console.warn('자동 제작 실패', e);
      }
      running.delete(id);
      await refresh();
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  updateActions(); // 누적 비용 표시
}

let checking = false;
/** now = 사람이 창을 열거나 버튼을 눌렀을 때: 미뤄둔 확인도 바로 */
async function checkAll(now = false) {
  if (checking || !state.apiKey) return;
  checking = true;
  try {
    const finished = [];
    for (const { id } of (await listJobs()).filter((j) => j.status === 'waiting' && (now || !(j.holdUntil > Date.now())))) {
      await withLock(id, async () => {
        const job = await getJob(id);
        if (job?.status === 'waiting' && await checkJob(job, state.apiKey, refresh)) finished.push(job);
      });
    }
    if (finished.length) {
      notify(`자동 제작: ${finished.map((j) => `“${j.name}”`).join(', ')} 완성! 보관함에 넣었습니다.`);
      updateActions();
    }
  } catch (e) {
    console.warn('자동 제작 확인 실패', e);
  } finally {
    checking = false;
    await refresh();
  }
}

// ── 진행 목록 ─────────────────────────────────

const fmt = (ms) => new Date(ms).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function statusText(job, active) {
  if (job.status === 'done') return `완성 · 보관함에 있어요${job.missing ? ` · 그림 ${job.missing}장은 실패해서 열어서 다시 만들어야 해요` : ''}`;
  if (job.status === 'failed') return `멈춤 · ${job.error}`;
  if (job.status === 'review') {
    return '원고 승인 대기 · \'원고 보기\'로 열어 고치고 승인하세요';
  }
  if (job.status === 'waiting') {
    const now = job.cancelling ? '취소하는 중' : `그림 ${job.progress ?? 0}/${job.requests.length}장 · 창을 닫아도 됩니다 · 늦어도 ${fmt(job.sentAt + 86400000)}`;
    return `${now}${job.error ? ` · 확인 실패: ${job.error}` : ''}`;
  }
  if (!active) return '중간에 창이 닫혀 멈췄어요';
  return job.status === 'submitting' ? '그림 맡기는 중 · 창을 닫지 마세요' : '글 만드는 중 · 창을 닫지 마세요';
}

const ACTIONS = {
  open: { label: '열기', run: async (job) => {
    if (!confirm(`“${job.name}” 세트를 엽니다. 지금 작업은 이 세트로 바뀌니, 남겨둘 작업이면 먼저 보관함에 저장하세요. 열까요?`)) return;
    try { await openSet(job.setId); } catch { notify('보관함에서 지워진 세트입니다.', 'error'); }
  } },
  review: { label: '원고 보기', run: async (job) => {
    if (!confirm(`“${job.name}” 원고를 편집기로 엽니다. 지금 작업은 이 원고로 바뀌니, 남겨둘 작업이면 먼저 보관함에 저장하세요. 열까요?`)) return;
    await openReview(job);
  } },
  retry: { label: '이어서 하기', run: async (job) => { if (!needsKey()) await run([job.id]); } },
  edit: { label: '원문 고치기', run: async (job) => {
    if (sources.length >= MAX_SOURCES) return notify(`원문 칸이 가득 찼습니다(최대 ${MAX_SOURCES}개).`, 'error');
    const setting = clean({ count: job.count, tone: job.tone, cover: job.base?.coverLayout, style: job.base?.settings?.imageStyle, modern: Boolean(job.modern) });
    sources = [...sources.filter((s) => s.text.trim()), { ...setting, text: job.source }];
    saveSources();
    await deleteJob(job.id);
    renderSources();
    $('autoSources').lastElementChild.querySelector('textarea').focus();
  } },
  cancel: { label: '취소', run: async (job) => {
    if (needsKey() || !confirm('맡긴 그림을 취소할까요? 이미 완성된 그림은 비용이 나가고, 그 그림만 넣어 보관함에 저장합니다.')) return;
    try {
      await cancelBatch(state.apiKey, job.batchId);
      await checkAll(true);
    } catch (e) {
      if (confirm(`취소하지 못했습니다: ${e?.message || e}\n\n목록에서만 지울까요? 지우면 완성된 그림도 받을 수 없습니다.`)) await deleteJob(job.id);
    }
  } },
  remove: { label: '지우기', run: async (job) => {
    if (job.status !== 'done' && !confirm('이 작업을 목록에서 지울까요? 만든 글도 함께 사라집니다.')) return;
    await deleteJob(job.id); // 완성된 세트는 보관함에 그대로
  } },
};

function actionsFor(job, active) {
  if (active) return [];
  if (job.status === 'done') return ['open', 'remove'];
  if (job.status === 'review') return ['review', 'remove'];
  if (job.status === 'waiting') return job.cancelling ? [] : ['cancel'];
  return ['retry', ...(job.draft ? [] : ['edit']), 'remove'];
}

async function refresh() {
  jobs = await listJobs();
  const locked = await lockedIds();
  const busy = jobs.filter((j) => !['done', 'failed'].includes(j.status)).length;
  $('autoOpen').textContent = busy ? `자동 제작 (${busy})` : '자동 제작';
  if (!$('autoDialog').open) return;
  $('autoJobsTitle').hidden = !jobs.length;
  $('autoList').replaceChildren(...jobs.map((job) => {
    // 그림을 기다리는 중의 잠깐 확인은 처리 중으로 보지 않음
    const active = job.status !== 'waiting' && (running.has(job.id) || locked.has(lockName(job.id)));
    const li = document.createElement('li');
    li.className = `auto-job ${job.status}`;
    li.innerHTML = '<div class="set-info"><b></b><span></span></div><div class="set-actions"></div>';
    li.querySelector('b').textContent = job.name;
    li.querySelector('span').textContent = statusText(job, active);
    li.querySelector('.set-actions').replaceChildren(...actionsFor(job, active).map((key) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ghost icon';
      btn.textContent = ACTIONS[key].label;
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try { await ACTIONS[key].run(job); } finally { await refresh(); }
      });
      return btn;
    }));
    return li;
  }));
}

export function initAuto() {
  const list = (items) => items.map((o) => `<option value="${o.id}">${o.label}</option>`).join('');
  options = {
    count: '<option value="auto">자동 (내용에 맞게)</option>'
      + Array.from({ length: MAX_BODY_COUNT - 1 }, (_, i) => `<option value="${i + 2}">${i + 2}장</option>`).join(''),
    tone: list(TONES),
    cover: list(COVER_LAYOUTS.filter((l) => !l.hidden)),
    style: list(IMAGE_STYLES),
  };
  let saved = [];
  try { saved = JSON.parse(store.get(SOURCES_KEY) || '[]'); } catch { /* 저장된 원문 없음 */ }
  // 예전에는 원문 글만 저장했음
  sources = (Array.isArray(saved) ? saved : []).slice(0, MAX_SOURCES)
    .map((s) => (typeof s === 'string' ? { text: s } : s)).filter((s) => s && typeof s === 'object').map(clean);
  if (!sources.length) sources = [blank()];
  $('autoOpen').addEventListener('click', async () => {
    renderSources();
    $('autoDialog').showModal();
    await refresh();
    checkAll(true);
  });
  $('autoClose').addEventListener('click', () => $('autoDialog').close());
  $('autoAdd').addEventListener('click', () => {
    sources.push(blank(sources[sources.length - 1]));
    saveSources();
    renderSources();
    $('autoSources').lastElementChild.querySelector('textarea').focus();
  });
  $('autoRun').addEventListener('click', start);
  // 글을 만들거나 그림을 맡기는 동안 창을 닫으려 하면 한 번 물어봄
  window.addEventListener('beforeunload', (e) => { if (running.size) e.preventDefault(); });
  initReview();
  checkAll();
  setInterval(() => { if (jobs.some((j) => j.status === 'waiting')) checkAll(); }, CHECK_EVERY);
}

// ── 원고 검수 (편집기 위 띠) ─────────────────────

async function initReview() {
  const id = reviewJobId();
  const job = id ? await getJob(id) : null;
  if (!job || job.status !== 'review') {
    if (id) endReview(); // 지워졌거나 이미 승인한 작업
    return;
  }
  $('reviewBar').hidden = false;
  $('reviewText').textContent = '글을 고친 뒤 승인하면 지금 화면의 글로 그림을 맡겨요.';
  $('reviewStop').onclick = () => {
    endReview();
    $('reviewBar').hidden = true;
    notify('검수를 그만뒀어요. 작업은 자동 제작 목록에 승인 대기로 남아 있어요.');
  };
  $('reviewApprove').onclick = async () => {
    if (needsKey()) return;
    if (!confirm('지금 화면의 글로 그림을 맡길까요? 승인한 뒤에는 글을 고쳐도 맡긴 그림에는 반영되지 않아요.')) return;
    const btn = $('reviewApprove');
    btn.disabled = true;
    btn.textContent = '맡기는 중…';
    try {
      saveDraft();
      await withLock(job.id, async () => {
        const fresh = await getJob(job.id);
        if (fresh?.status !== 'review') throw new Error('이미 처리된 작업이에요.');
        running.add(job.id);
        try { await approveJob(fresh, draftData(), state.apiKey, refresh); } finally { running.delete(job.id); }
        if (fresh.status === 'failed') throw new Error(fresh.error);
      });
      endReview();
      $('reviewBar').hidden = true;
      notify('승인했어요. 그림이 다 되면 보관함에 세트로 들어가요. 진행은 자동 제작 창에서 볼 수 있어요.');
    } catch (e) {
      notify(`맡기지 못했어요: ${e?.message || e}. 자동 제작 창에서 '이어서 하기'로 다시 시도할 수 있어요.`, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = '승인하고 그림 맡기기';
      await refresh();
    }
  };
}
