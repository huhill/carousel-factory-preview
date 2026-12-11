// 원문으로 구성 · 인스타 캡션

import { MAX_BODY_COUNT, TEXT_EFFORTS, TEXT_MODEL } from './config.js?v=20261211110636';
import { addSpend, formatKrw, formatUsd } from './pricing.js?v=20261211110636';
import { buildComposeRequest, KIND_LABELS, modernBlock, normalizeComposition, TONES } from './compose.js?v=20261211110636';
import { emptyLinks, fetchLinks, hasChoice, pickedModern, renderPicker } from './modern-picker.js?v=20261211110636';
import { issueText, liveIssues, makeChecker, SHORT_TEXT } from './fact-check.js?v=20261211110636';
import { requestStructured } from './providers/openai-text.js?v=20261211110636';
import { $, checkedText, makeBody, saveDraft, slides, state } from './app-state.js?v=20261211110636';
import { changed, notify } from './app-ui.js?v=20261211110636';
import { toggleSettings } from './app-settings.js?v=20261211110636';
import { updateActions } from './app-generate.js?v=20261211110636';

// ── 시작 ───────────────────────────────────────

// ── 원문으로 카드 구성 ─────────────────────────

export function initCompose() {
  const dialog = $('composeDialog');
  $('composeCount').innerHTML = '<option value="auto">자동 (내용에 맞게)</option>'
    + Array.from({ length: MAX_BODY_COUNT - 1 }, (_, i) => i + 2)
      .map((n) => `<option value="${n}">${n}장</option>`).join('');
  $('composeTone').innerHTML = TONES.map((t) => `<option value="${t.id}">${t.label}</option>`).join('');
  // 기본은 AI 가 원문을 보고 판단. 판단이 틀렸을 때만 골라서 다시 구성
  $('composeKind').innerHTML = '<option value="auto">자동 (AI가 판단)</option>'
    + Object.entries(KIND_LABELS).map(([id, label]) => `<option value="${id}">${label}</option>`).join('');
  $('composeEffort').innerHTML = TEXT_EFFORTS.map((e) => `<option value="${e.id}">${e.label}</option>`).join('');
  $('composeEffort').value = state.settings.composeEffort ?? TEXT_MODEL.reasoning;
  $('composeEffort').addEventListener('change', () => { state.settings.composeEffort = $('composeEffort').value; saveDraft(); });
  const source = $('composeSource');
  const updateLength = () => { $('composeLength').textContent = `${[...source.value].length.toLocaleString('ko-KR')}자`; };
  // 원문이 바뀌면 찾은 후보는 다시 (적어 둔 직접 입력 방향은 남김)
  source.addEventListener('input', () => { updateLength(); if (hasChoice(links)) resetLinks(); });
  $('composeModern').addEventListener('change', resetLinks);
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

export async function runCompose() {
  const source = $('composeSource').value.trim();
  const showError = (text) => { $('composeError').textContent = text; $('composeError').hidden = false; };
  $('composeError').hidden = true;
  if ([...source].length < 30) return showError('원문을 30자 이상 붙여넣어 주세요.');
  if (!state.apiKey) {
    $('composeDialog').close();
    toggleSettings(true);
    $('apiKey').focus();
    return notify('OpenAI API 키를 먼저 입력하세요.', 'error');
  }
  const hasText = state.title.trim() || state.bodies.some((b) => b.text.trim() || b.schedule.rows.some((r) => r.value.trim()));
  if (hasText && !confirm('지금 카드의 글을 새 내용으로 바꿉니다. 진행할까요?')) return;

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
  const modern = pickedModern(links);

  const count = $('composeCount').value;
  const request = buildComposeRequest({
    source,
    slideCount: count === 'auto' ? 'auto' : Number(count),
    tone: $('composeTone').value,
    allowSchedule: $('composeSchedule').checked,
    modern,
    kind: $('composeKind').value,
  });
  btn.disabled = true;
  btn.textContent = '구성 중… (수십 초 걸릴 수 있어요)';
  try {
    const { data, usage } = await requestStructured({
      apiKey: state.apiKey, model: TEXT_MODEL.id, reasoning: $('composeEffort').value || TEXT_MODEL.reasoning, ...request,
    });
    const result = normalizeComposition(data);
    const usd = usage
      ? ((usage.input_tokens ?? 0) * TEXT_MODEL.price.input + (usage.output_tokens ?? 0) * TEXT_MODEL.price.output) / 1e6
      : null;
    if (usd != null) addSpend(usd);
    // 원문 정보가 부족하면 카드는 그대로 두고 창에서 안내만
    if (result.insufficient || !result.slides.length) {
      throw new Error(`원문 정보가 부족해 카드를 만들지 않았어요. ${result.missing || '기사, 보도자료, 메모처럼 구체적인 내용이 담긴 글을 더 붙여넣어 주세요.'}`
        + (usd != null ? ` (이번 요청 비용 ${formatKrw(usd)})` : ''));
    }
    const flagged = applyComposition(result, source + modernBlock(modern));
    const fewer = count !== 'auto' && result.slides.length < Number(count)
      ? ` 원문 내용에 맞춰 본문을 ${count}장 대신 ${result.slides.length}장으로 줄였어요.` : '';
    const review = flagged ? ` '확인 필요' 표시가 ${flagged}곳 있으니 원문과 비교해 보세요.` : '';
    if (usd != null) {
      const kindNote = $('composeKind').value === 'auto' ? ` '${KIND_LABELS[result.kind]}' 구성으로 썼어요. 다르게 쓰려면 원문 구성 창의 '글 구성'을 바꿔 다시 실행하세요.` : '';
      notify(`카드 ${result.slides.length + 2}장과 캡션을 만들었습니다. (실사용 ${formatUsd(usd)} · ${formatKrw(usd)}) 글자를 눌러 다듬은 뒤 이미지를 생성하세요.${kindNote}${fewer}${review}`);
    }
    $('composeDialog').close();
    resetLinks();
  } catch (e) {
    showError(e?.message || String(e));
  } finally {
    btn.disabled = false;
    runLabel();
  }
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
  const check = source ? makeChecker(source) : () => [];
  const titleAlts = [...new Set([result.title, ...(result.titleAlternatives ?? [])].filter(Boolean))];
  const ctaAlts = result.cta ? [...new Set([result.cta, ...(result.ctaAlternatives ?? [])])] : [];
  return {
    titleAlts,
    ctaAlts,
    bodies: result.slides.map((sl) => {
      const text = checkedText({ kind: 'body', layout: sl.layout, text: sl.text, schedule: { rows: sl.rows, captions: sl.captions.join('\n') } });
      const issues = check(text, sl.evidence);
      return sl.layout !== 'schedule' && [...sl.text].length < SHORT_TEXT ? [...issues, { type: 'short', value: '' }] : issues;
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
  if (result.cta) state.cta = result.cta;
  state.ctaAlts = check.ctaAlts;
  state.bodies = result.slides.map((sl) => makeBody(sl.text, sl.layout, sl.layout === 'schedule'
    ? { rows: sl.rows, captions: sl.captions.join('\n') }
    : null));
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
