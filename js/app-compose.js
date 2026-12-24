// 원문으로 구성 · 인스타 캡션

import { MAX_BODY_COUNT, TEXT_EFFORTS, TEXT_MODEL } from './config.js?v=20261223175643';
import { addSpend, formatKrw, formatUsd } from './pricing.js?v=20261223175643';
import { KIND_LABELS, makeOrigin, modernBlock, normalizeComposition, TONES } from './compose.js?v=20261223175643';
import { resolveKind } from './notice.js?v=20261223175643';
import { composeOnce } from './compose-check.js?v=20261223175643';
import { emptyLinks, fetchLinks, hasChoice, pickedModern, renderPicker } from './modern-picker.js?v=20261223175643';
import { issueText, liveIssues, makeChecker, SHORT_TEXT } from './fact-check.js?v=20261223175643';
import { $, checkedText, curationStyle, isItemLayout, makeBody, saveDraft, slides, state } from './app-state.js?v=20261223175643';
import { changed, notify } from './app-ui.js?v=20261223175643';
import { toggleSettings } from './app-settings.js?v=20261223175643';
import { updateActions } from './app-generate.js?v=20261223175643';

// ── 시작 ───────────────────────────────────────

// ── 원문으로 카드 구성 ─────────────────────────

export function initCompose() {
  const dialog = $('composeDialog');
  $('composeCount').innerHTML = '<option value="auto">자동 (내용에 맞게)</option>'
    + Array.from({ length: MAX_BODY_COUNT - 1 }, (_, i) => i + 2)
      .map((n) => `<option value="${n}">${n}장</option>`).join('');
  $('composeTone').innerHTML = TONES.map((t) => `<option value="${t.id}">${t.label}</option>`).join('');
  // 자동: 골라 소개하는 목록 글이면 큐레이션, 행사·공지 글이면 공지 지시문(일정 장 있음), 나머지는 이야기 지시문
  $('composeKind').innerHTML = `<option value="auto">자동 (내용에 맞게)</option><option value="story">이야기</option><option value="notice">${KIND_LABELS.notice}</option>`
    + ['A', 'B', 'C'].map((x) => `<option value="cur${x}">큐레이션 ${x}</option>`).join('');
  $('composeEffort').innerHTML = TEXT_EFFORTS.map((e) => `<option value="${e.id}">${e.label}</option>`).join('');
  $('composeEffort').value = state.settings.composeEffort ?? TEXT_MODEL.reasoning;
  $('composeEffort').addEventListener('change', () => { state.settings.composeEffort = $('composeEffort').value; saveDraft(); });
  const source = $('composeSource');
  // 원문이 바뀌면 찾은 후보는 다시 (적어 둔 직접 입력 방향은 남김)
  source.addEventListener('input', () => { updateLength(); if (hasChoice(links)) resetLinks(); });
  $('composeModern').addEventListener('change', resetLinks);
  for (const id of ['composeKind', 'composeSchedule', 'composeModern']) $(id).addEventListener('change', updateLength);
  $('composeOpen').addEventListener('click', () => {
    $('composeError').hidden = true;
    updateLength();
    if ($('composeModern').checked && !links) resetLinks();
    dialog.showModal();
    source.focus();
  });
  $('composeClose').addEventListener('click', () => dialog.close());
  $('composeRun').addEventListener('click', runCompose);
}

const updateLength = () => {
  const { source, kind, allowSchedule, curStyle } = readOpts();
  const how = kind === 'curation' ? ` · 큐레이션 ${curStyle.slice(-1)}로 만들어요 (항목마다 한 장 + 정리 장)` : kind !== 'notice' ? '' : ` · 행사·공지 글로 만들어요${allowSchedule ? ' (일정 정보가 있으면 일정 장도 함께)' : ''}`;
  $('composeLength').textContent = `${[...source].length.toLocaleString('ko-KR')}자${how}`;
};
const showError = (text) => { $('composeError').textContent = text; $('composeError').hidden = false; };
const spendText = (usd) => (usd != null ? ` (이번 요청 비용 ${formatKrw(usd)})` : '');

function readOpts() {
  const count = $('composeCount').value;
  const source = $('composeSource').value.trim();
  const modern = pickedModern(links);
  const pick = $('composeKind').value;
  const chosen = isItemLayout(pick); // 큐레이션 A·B·C 를 직접 고름
  return {
    source,
    slideCount: count === 'auto' ? 'auto' : Number(count),
    tone: $('composeTone').value,
    allowSchedule: $('composeSchedule').checked,
    modern,
    kind: resolveKind(chosen ? 'curation' : pick, source, modern),
    curStyle: chosen ? pick : curationStyle(),
  };
}

function needsApiKey() {
  if (state.apiKey) return false;
  $('composeDialog').close();
  toggleSettings(true);
  $('apiKey').focus();
  notify('OpenAI API 키를 먼저 입력하세요.', 'error');
  return true;
}

const hasCardText = () => state.title.trim() || state.bodies.some((b) => b.text.trim() || b.item.name.trim() || b.schedule.rows.some((r) => r.value.trim()));

export async function runCompose() {
  $('composeError').hidden = true;
  const source = $('composeSource').value.trim();
  if ([...source].length < 30) return showError('원문을 30자 이상 붙여넣어 주세요.');
  if (needsApiKey()) return;

  const btn = $('composeRun');
  // 요즘 이야기로 시작: 후보를 먼저 받아 보여주고, 고른 뒤 다시 누르면 구성
  if ($('composeModern').checked && !hasChoice(links)) {
    btn.disabled = true;
    btn.textContent = '요즘 이야기 찾는 중…';
    try {
      links = await fetchLinks(state.apiKey, source, links);
      renderLinks();
      updateActions();
    } catch (e) {
      showError(e?.message || String(e));
    } finally {
      btn.disabled = false;
      runLabel();
    }
    return;
  }
  const opts = readOpts();
  const reasoning = $('composeEffort').value || TEXT_MODEL.reasoning;
  let usd = null;
  const spend = (v) => { usd = (usd ?? 0) + v; addSpend(v); };
  btn.disabled = true;
  try {
    if (hasCardText() && !confirm('지금 카드의 글을 새 내용으로 바꿉니다. 진행할까요?')) return;
    btn.textContent = '구성 중… (수십 초 걸릴 수 있어요)';
    finishCompose(await composeOnce({ apiKey: state.apiKey, reasoning, opts, onSpend: spend }), opts, usd, reasoning);
  } catch (e) {
    showError((e?.message || String(e)) + spendText(usd));
  } finally {
    btn.disabled = false;
    runLabel();
  }
}

/** 받은 글을 카드에 반영하고 알림 */
function finishCompose(data, opts, usd, effort) {
  const result = normalizeComposition(data);
  // 원문 정보가 부족하면 카드는 그대로 두고 창에서 안내만
  if (result.insufficient || !result.slides.length) {
    throw new Error(`원문 정보가 부족해 카드를 만들지 않았어요. ${result.missing || '기사, 보도자료, 메모처럼 구체적인 내용이 담긴 글을 더 붙여넣어 주세요.'}`);
  }
  if (opts.kind === 'curation') state.settings.curStyle = opts.curStyle;
  state.origin = makeOrigin(result, opts, { route: 'compose', effort });
  const table = result.slides.some((sl) => sl.layout === 'schedule') ? ' 일정 장도 넣었어요.' : opts.kind === 'curation' ? ' 항목 사진은 카드에 직접 넣어 주세요.' : '';
  const blank = opts.kind === 'curation' ? result.slides.filter((sl) => sl.name && !sl.text.trim()).map((sl) => sl.name) : [];
  const empty = blank.length ? ` 원문에 설명이 없는 항목은 이유를 비워 뒀어요: ${blank.join(', ')}.` : '';
  const flagged = applyComposition(result, opts.source + modernBlock(opts.modern));
  const count = opts.slideCount;
  const fewer = count !== 'auto' && result.slides.length < count
    ? ` 원문 내용에 맞춰 본문을 ${count}장 대신 ${result.slides.length}장으로 줄였어요.` : '';
  const review = flagged ? ` '확인 필요' 표시가 ${flagged}곳 있으니 원문과 비교해 보세요.` : '';
  notify(`카드 ${result.slides.length + 2}장과 캡션을 만들었습니다.${usd != null ? ` (실사용 ${formatUsd(usd)} · ${formatKrw(usd)})` : ''} 글자를 눌러 다듬은 뒤 이미지를 생성하세요.${table}${empty}${fewer}${review}`);
  $('composeDialog').close();
}

// ── 요즘 이야기 후보 ──────────────────────────

let links = null; // 고르기 상태 (modern-picker)

/** 체크하면 빈 고르기 화면(AI 후보 찾기 · 직접 입력), 풀면 숨김 */
function resetLinks() {
  const on = $('composeModern').checked;
  links = on ? emptyLinks(links?.hint ?? '') : null;
  if (on) renderLinks();
  else { $('composeLinks').hidden = true; $('composeLinks').replaceChildren(); }
  runLabel();
}

function runLabel() {
  $('composeRun').textContent = !links ? '카드 만들기' : hasChoice(links) ? '고른 이야기로 카드 만들기' : 'AI 후보 찾기 (약 5원)';
}

function renderLinks() {
  renderPicker($('composeLinks'), links, {
    name: 'composeLink', source: () => $('composeSource').value, apiKey: () => state.apiKey,
    notReady: () => ([...$('composeSource').value.trim()].length < 30 ? '원문을 30자 이상 먼저 붙여넣어 주세요.' : ''),
    onChange: runLabel, onSpend: updateActions,
  });
}

/** AI 가 준 글을 원문과 대조해 장마다 확인할 곳을 찾음 (화면은 바꾸지 않음) */
export function checkComposition(result, source = '') {
  // 큐레이션의 '책 5권'처럼 항목을 센 숫자는 원문에 없어도 됨
  const picks = String(result.slides.filter((sl) => isItemLayout(sl.layout)).length || '');
  const compare = source ? makeChecker(source) : () => [];
  const check = (...args) => compare(...args).filter((i) => !(picks && i.type === 'number' && i.value === picks));
  const titleAlts = [...new Set([result.title, ...(result.titleAlternatives ?? [])].filter(Boolean))];
  const ctaAlts = result.cta ? [...new Set([result.cta, ...(result.ctaAlternatives ?? [])])] : [];
  return {
    titleAlts,
    ctaAlts,
    bodies: result.slides.map((sl) => {
      const text = checkedText({ kind: 'body', layout: sl.layout, text: sl.text, item: { name: sl.name ?? '', meta: sl.meta ?? '' }, schedule: { rows: sl.rows, captions: sl.captions.join('\n') } });
      if (sl.layout === 'curList') return check(text);
      const issues = check(text, sl.evidence);
      return sl.layout !== 'schedule' && !isItemLayout(sl.layout) && [...sl.text].length < SHORT_TEXT ? [...issues, { type: 'short', value: '' }] : issues;
    }),
    // 후보를 바꿔 끼워도 그 타이틀에 있는 문제만 보이도록 후보 전체를 한꺼번에 검사
    cover: titleAlts.flatMap((t) => check(t)),
    cta: ctaAlts.flatMap((t) => check(t)),
    caption: check(result.caption),
  };
}

/** 카드에 반영하고 원문과 대조. @returns {number} 확인이 필요한 곳 수 */
export function applyComposition(result, source = '') {
  const check = checkComposition(result, source);
  state.title = result.title;
  state.titleAlts = check.titleAlts;
  // 후보 타이틀 모두 같은 핵심어 (주제가 같으므로)
  if (result.fileKeyword) for (const t of state.titleAlts) state.fileKeys[t] = result.fileKeyword;
  // 받은 끝 장 문구가 있을 때만 바꿈 (없으면 지금 문구 유지)
  if (result.cta) state.cta = result.cta;
  state.ctaAlts = check.ctaAlts;
  state.bodies = result.slides.map((sl) => makeBody(sl.text, sl.layout, sl.layout === 'schedule'
    ? { rows: sl.rows, captions: sl.captions.join('\n') }
    : null, '', sl));
  state.bodies.forEach((b, i) => { b.check = check.bodies[i]; });
  state.cover.check = check.cover;
  state.ctaSlot.check = check.cta;
  state.captionCheck = check.caption;
  state.caption = result.caption;
  state.hashtags = result.hashtags.join(' ');
  renderCaption();
  changed();
  updateActions();
  return slides().filter((s) => liveIssues(s.slot.check, checkedText(s)).length).length
    + (liveIssues(state.captionCheck, state.caption).length ? 1 : 0);
}

// ── 인스타 캡션 ────────────────────────────────

export function initCaption() {
  $('captionText').addEventListener('input', () => { state.caption = $('captionText').value; renderCaptionCheck(); saveDraft(); });
  $('captionCheckOk').addEventListener('click', () => { state.captionCheck = []; renderCaptionCheck(); saveDraft(); });
  $('captionTags').addEventListener('input', () => { state.hashtags = $('captionTags').value; saveDraft(); });
  $('captionCopy').addEventListener('click', async () => {
    const text = captionForCopy();
    try {
      await navigator.clipboard.writeText(text);
      $('captionCopy').textContent = '복사됨 ✓';
    } catch {
      // 클립보드 권한이 없으면 직접 선택해서 복사할 수 있게
      $('captionText').select();
      $('captionCopy').textContent = 'Ctrl+C 로 복사하세요';
    }
    setTimeout(() => { $('captionCopy').textContent = '캡션 복사'; }, 1800);
  });
  renderCaption();
}

function renderCaptionCheck() {
  const issues = liveIssues(state.captionCheck, state.caption);
  $('captionCheck').hidden = !issues.length;
  $('captionCheckText').textContent = `확인 필요: ${issueText(issues)}`;
}

export function renderCaption() {
  renderCaptionCheck();
  const has = Boolean(state.caption.trim() || state.hashtags.trim());
  $('captionPanel').hidden = !has;
  if (document.activeElement !== $('captionText')) $('captionText').value = state.caption;
  if (document.activeElement !== $('captionTags')) $('captionTags').value = state.hashtags;
}

export function captionForCopy() {
  return [state.caption.trim(), state.hashtags.trim()].filter(Boolean).join('\n\n');
}
