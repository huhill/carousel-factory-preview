// 요즘 이야기 후보: AI 후보 받기 · 직접 적은 방향 다듬기 · 고르기 화면 ('원문으로 구성'과 자동 제작이 함께 씀)
// 고르기 상태: { core, heavy, none, links, pick, hint, searched }
//   searched = AI 후보 찾기를 한 번이라도 했는지. 직접 입력만 해도 바로 고를 수 있음

import { TEXT_MODEL } from './config.js?v=20261210111720';
import { addSpend } from './pricing.js?v=20261210111720';
import { buildLinkRequest, buildRefineRequest, LINK_RELATIONS, normalizeLinks, normalizeRefined } from './compose.js?v=20261210111720';
import { requestStructured } from './providers/openai-text.js?v=20261210111720';

const HINT_PLACEHOLDER = '[무엇] 시작할 장면·사건·책과 저자\n[사실] 확실히 아는 것만 (애매한 연도·수치는 빼기)\n[연결] 같은 현상 / 흔한 생각 뒤집기 / 비유 · 어떻게 맺을지';

async function ask(apiKey, request) {
  const { data, usage } = await requestStructured({ apiKey, model: TEXT_MODEL.id, reasoning: 'low', ...request });
  if (usage) addSpend(((usage.input_tokens ?? 0) * TEXT_MODEL.price.input + (usage.output_tokens ?? 0) * TEXT_MODEL.price.output) / 1e6);
  return data;
}

/** 아직 아무것도 안 한 고르기 상태 (직접 적어 둔 방향은 남길 수 있음) */
export const emptyLinks = (hint = '') => ({ core: '', heavy: false, none: false, links: [], pick: 'none', hint, searched: false });

/** 후보를 찾았거나 직접 입력을 다듬어서, 고를 것이 생겼는지 */
export const hasChoice = (state) => Boolean(state && (state.searched || state.links.length));

/** AI 후보 받기. 이미 다듬어 둔 직접 입력 후보와 적어 둔 방향은 그대로 둠 */
export async function fetchLinks(apiKey, source, prev = null) {
  const found = normalizeLinks(await ask(apiKey, buildLinkRequest({ source })));
  const custom = (prev?.links ?? []).filter((l) => l.custom);
  const links = [...found.links, ...custom];
  const keepCustom = custom.length && prev.links[prev.pick]?.custom;
  const pick = keepCustom ? links.length - 1 : (found.none || !found.links.length ? (custom.length ? links.length - 1 : 'none') : 0);
  return { ...found, links, pick, hint: prev?.hint ?? '', searched: true };
}

/** 저장해 둔 고르기 상태가 쓸 만한지 (자동 제작 원문 칸에 저장) */
export function cleanLinks(saved) {
  if (!saved || typeof saved !== 'object' || !Array.isArray(saved.links)) return null;
  const links = saved.links
    .filter((l) => l && typeof l.story === 'string' && LINK_RELATIONS[l.relation])
    .map((l) => ({ relation: l.relation, title: String(l.title ?? ''), story: l.story, why: String(l.why ?? ''), check: String(l.check ?? ''),
      ...(l.custom ? { custom: true, conflict: String(l.conflict ?? ''), direction: String(l.direction ?? '') } : {}) }));
  const pick = saved.pick === 'none' || !(Number(saved.pick) >= 0 && Number(saved.pick) < links.length) ? 'none' : Number(saved.pick);
  // 예전 저장분(searched 없음)은 후보를 찾은 뒤에만 저장됐으므로 찾은 것으로 봄
  const searched = saved.searched ?? true;
  return { core: String(saved.core ?? ''), heavy: Boolean(saved.heavy), none: Boolean(saved.none), links, pick, hint: String(saved.hint ?? ''), searched: Boolean(searched) };
}

/** 고른 요즘 이야기 → 글 만들기에 넘길 값 (없이 만들기면 null) */
export function pickedModern(state) {
  if (!state || state.pick === 'none') return null;
  const l = state.links[state.pick];
  if (!l?.story.trim()) return null;
  return { story: l.story.trim(), relation: l.relation, core: state.core, ...(l.custom && l.direction ? { direction: l.direction } : {}) };
}

/**
 * 고르기 화면을 host 안에 그림. state 를 직접 고치고, 바뀔 때마다 onChange
 * @param opts { name: 라디오 묶음 이름, source: () => 원문, apiKey: () => 키,
 *               notReady: () => 원문이 아직 부족하면 안내 문구(아니면 ''), onChange, onSpend }
 */
export function renderPicker(host, state, opts) {
  const rerender = () => renderPicker(host, state, opts);
  const parts = [];
  const errorLine = () => {
    const err = document.createElement('small');
    err.className = 'notice error';
    err.hidden = true;
    return err;
  };
  // 공통: 키·원문 확인 → 실행 → 실패하면 그 자리에 안내
  const run = async (btn, err, busy, job) => {
    err.hidden = true;
    const fail = (text) => { err.textContent = text; err.hidden = false; };
    const notReady = opts.notReady?.() || '';
    if (notReady) return fail(notReady);
    const apiKey = opts.apiKey();
    if (!apiKey) return fail('OpenAI API 키를 먼저 입력하세요.');
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = busy;
    try {
      await job(apiKey);
      opts.onChange?.();
      opts.onSpend?.();
      rerender();
    } catch (e) {
      fail(e?.message || String(e));
      btn.disabled = false;
      btn.textContent = label;
    }
  };

  // ① AI 후보 찾기
  const search = document.createElement('div');
  search.className = 'modern-custom-row';
  search.innerHTML = '<button type="button" class="ghost"></button>';
  const searchBtn = search.querySelector('button');
  searchBtn.textContent = state.searched ? 'AI 후보 다시 찾기 (약 5원)' : 'AI 후보 찾기 (약 5원)';
  const searchErr = errorLine();
  search.append(searchErr);
  searchBtn.addEventListener('click', () => run(searchBtn, searchErr, '요즘 이야기 찾는 중…', async (apiKey) => {
    Object.assign(state, await fetchLinks(apiKey, opts.source().trim(), state));
  }));
  parts.push(search);

  // ② 직접 입력: 적은 방향을 AI 가 후보 하나로 다듬어 목록에 넣음 (원문 핵심이 없으면 같이 정함)
  const custom = document.createElement('div');
  custom.className = 'modern-custom';
  custom.innerHTML = '<b>직접 입력</b><small class="hint">원하는 요즘 이야기나 책·저자를 적고 다듬기를 누르면 후보로 만들어 드려요. AI 후보를 찾지 않아도 바로 쓸 수 있어요.</small>'
    + '<textarea rows="3"></textarea><div class="modern-custom-row"><button type="button" class="ghost">이 방향으로 다듬기 (약 5원)</button></div>';
  const hint = custom.querySelector('textarea');
  hint.placeholder = HINT_PLACEHOLDER;
  hint.value = state.hint;
  hint.setAttribute('aria-label', '직접 입력할 요즘 이야기 방향');
  hint.addEventListener('input', () => { state.hint = hint.value; opts.onChange?.(); });
  const refineBtn = custom.querySelector('button');
  const refineErr = errorLine();
  custom.querySelector('.modern-custom-row').append(refineErr);
  refineBtn.addEventListener('click', () => {
    const text = hint.value.trim();
    if ([...text].length < 4) { refineErr.textContent = '어떤 이야기로 시작할지 조금 더 적어 주세요.'; refineErr.hidden = false; return; }
    run(refineBtn, refineErr, '다듬는 중…', async (apiKey) => {
      const { core, ...rest } = normalizeRefined(await ask(apiKey, buildRefineRequest({ source: opts.source(), hint: text, core: state.core })), text);
      if (!rest.story) throw new Error('다듬은 결과가 비어 있어요. 방향을 조금 더 구체적으로 적어 주세요.');
      if (!state.core) state.core = core;
      state.links = [...state.links.filter((l) => !l.custom), { ...rest, custom: true }]; // 직접 입력 후보는 하나만
      state.pick = state.links.length - 1;
    });
  });
  parts.push(custom);

  // ③ 고르기 (찾았거나 다듬은 뒤에만)
  if (hasChoice(state)) {
    const head = document.createElement('p');
    head.className = 'modern-head';
    head.innerHTML = '어떤 요즘 이야기로 시작할까요? <small>AI가 기억으로 쓴 내용이라 틀릴 수 있어요. 확인하고 필요하면 고쳐 주세요.</small>';
    parts.push(head);
    if (state.core) {
      const core = document.createElement('p');
      core.className = 'modern-core';
      core.textContent = `원문의 핵심: ${state.core}`;
      parts.push(core);
    }
    if (state.heavy && state.links.some((l) => !l.custom)) {
      const heavy = document.createElement('p');
      heavy.className = 'modern-heavy';
      heavy.textContent = '무거운 주제예요. 일상 장면과 이으면 가볍게 보일 수 있으니 직접 판단해 골라 주세요.';
      parts.push(heavy);
    }

    const select = (value) => { state.pick = value; opts.onChange?.(); };
    const item = (value, build) => {
      const label = document.createElement('label');
      label.className = 'modern-link';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = opts.name;
      radio.checked = state.pick === value;
      radio.addEventListener('change', () => select(value));
      const box = document.createElement('div');
      label.append(radio, box);
      build(box, () => { radio.checked = true; select(value); });
      return label;
    };

    state.links.forEach((l, i) => parts.push(item(i, (box, choose) => {
      box.innerHTML = '<b><span class="modern-rel"></span></b><textarea rows="3"></textarea><small class="hint"></small><small class="modern-check"></small><small class="modern-check modern-conflict"></small>';
      box.querySelector('b').prepend(l.custom ? `직접 입력 · ${l.title}` : l.title);
      box.querySelector('.modern-rel').textContent = LINK_RELATIONS[l.relation];
      const area = box.querySelector('textarea');
      area.value = l.story;
      area.setAttribute('aria-label', `${l.title} 내용`);
      area.addEventListener('focus', choose);
      area.addEventListener('input', () => { l.story = area.value; opts.onChange?.(); });
      box.querySelector('.hint').textContent = l.why;
      box.querySelector('.modern-check').textContent = l.check ? `확인 필요: ${l.check}` : '';
      box.querySelector('.modern-conflict').textContent = l.conflict ? `원문과 부딪칠 수 있어요: ${l.conflict}` : '';
    })));

    parts.push(item('none', (box) => {
      const empty = state.searched && state.none && !state.links.some((l) => !l.custom);
      box.innerHTML = `<b>요즘 이야기 없이 만들기</b>${empty ? '<small class="hint">핵심 주장에 맞게 이어지는 요즘 이야기를 찾지 못했어요. 직접 입력으로 적어 볼 수도 있어요.</small>' : ''}`;
    }));
  }
  host.replaceChildren(...parts);
  host.hidden = false;
}
