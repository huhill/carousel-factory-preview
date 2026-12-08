// 원문 → 카드뉴스 구성 요청 만들기 (지시문 + 응답 형식)

import { plainText } from './render.js?v=20261208135313';
import { MAX_BODY_COUNT, SLIDE_LAYOUTS } from './config.js?v=20261208135313';

const limitOf = (id) => SLIDE_LAYOUTS.find((l) => l.id === id)?.limit;

const EDITORIAL_PROMPT = `너는 한국어 인스타그램 지식 채널의 편집자다. 독자가 다 읽은 뒤 누군가에게 자기 말로 전하고 싶어지는 카드뉴스 한 편을 써라. 다음 세 단계로 편집하고 완성된 원고와 지정된 필드만 출력한다.

1. 해체 — 쓸 재료를 고른다.
원문에서 독자에게 직접 보여줄 수 있는 장면, 행동, 발언, 실험 결과, 개념의 차이를 추린다. 사실, 증언, 가정, 해석을 구분한다. 원문에 없는 대사·심리·인과관계를 보태지 않는다.

2. 분석 — 읽는 보람을 한 문장으로 잡는다.
‘독자는 처음에 ___라고 생각할 수 있다. 그런데 ___를 보면 ___를 이해하게 된다.’ 가운데 칸에는 원문의 구체적인 재료가 들어가야 한다. 반전이 없다면 독자가 헷갈리던 차이를 선명하게 보여주는 것으로 충분하다. 이 이해에 필요한 근거와 핵심 개념을 남기고, 없어도 뜻이 같은 정보는 덜어낸다.

3. 생성 — 원문을 읽지 않은 친구 한 명에게 이 이야기를 들려주듯 쓴다.
편집하면서 내린 판단은 장면의 순서와 단어 선택으로 보여준다. 개념에 이름을 붙일 때는 그 뜻이 드러나는 행동이나 사례 바로 옆에서 한 번 짚는다.
제목 후보 다섯 개는 서로 다른 진입점을 제시하되 본문에서 답할 수 있어야 한다. 첫 본문 장은 제목에서 궁금해진 것을 한 걸음 진전시킨다. 이후에는 앞 장을 읽은 독자에게 새로 필요한 내용만 쓴다. 한 문장이면 충분한 장은 거기서 멈춘다. 강조할 만한 구절은 본문 장마다 최대 한 곳에 **==이렇게==** 표시한다. 마지막에는 이 글을 읽어서 다르게 보이는 장면이나 사실을 남긴다. 질문이나 행동 유도 문구는 그 결말에서 자연스럽게 이어질 때 쓴다.

내보내기 전에 ‘이 장을 빼면 무엇을 이해하지 못하게 되는가?’라고 묻는다. 답이 없는 장은 합치거나 뺀다. 결말을 이해하는 데 필요한 연결이 빠졌다면 원문에서 되살린다.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['insufficient', 'missing', 'title', 'title_alternatives', 'file_keyword', 'slides', 'cta', 'caption', 'hashtags'],
  properties: {
    insufficient: { type: 'boolean', description: '원문에 카드뉴스를 만들 구체 정보가 부족하면 true' },
    missing: { type: 'string', description: 'insufficient 일 때 더 필요한 정보를 한 문장으로. 아니면 빈 문자열' },
    title: { type: 'string', description: '썸네일 타이틀(가장 좋은 안). 2줄 이내, 줄을 나눌 곳에 \\n' },
    file_keyword: { type: 'string', description: '파일 이름용 핵심어. 이 카드뉴스가 다루는 핵심 대상을 조사 없는 명사 1~2단어로 (예: 감독, 재레드 다이아몬드, 정의란 무엇인가)' },
    title_alternatives: {
      type: 'array',
      description: '대표 제목과 서로 다른 관점으로 쓴 후보 4개',
      items: { type: 'string' },
    },
    slides: {
      type: 'array',
      description: '본문 장 목록 (썸네일·CTA 제외)',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['role', 'evidence', 'layout', 'text', 'rows', 'captions'],
        properties: {
          role: { type: 'string', description: '이 장의 역할과 전할 내용 한 가지 (예: 전개 - 왜 실패했는지)' },
          evidence: {
            type: 'array',
            description: '이 장의 근거가 되는 원문 구절 1~2개. 원문에서 8~60자를 한 글자도 바꾸지 않고 이어진 그대로 복사',
            items: { type: 'string' },
          },
          layout: { type: 'string', enum: SLIDE_LAYOUTS.filter((l) => !l.manual).map((l) => l.id) },
          text: { type: 'string', description: 'basic/emphasis 의 본문. schedule 이면 빈 문자열' },
          rows: {
            type: 'array',
            description: 'schedule 의 항목/일정 표. 그 외 형식은 빈 배열',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['label', 'value'],
              properties: { label: { type: 'string' }, value: { type: 'string' } },
            },
          },
          captions: { type: 'array', description: 'schedule 아래 * 캡션. 그 외 형식은 빈 배열', items: { type: 'string' } },
        },
      },
    },
    cta: { type: 'string', description: '원고의 결말을 담는 마지막 장 문구. 2줄 이내' },
    caption: { type: 'string', description: '인스타그램 게시글 본문' },
    hashtags: { type: 'array', items: { type: 'string' } },
  },
};

/**
 * @param {{source:string, slideCount:'auto'|number, allowSchedule:boolean}} opts
 */
export function buildComposeRequest({ source, slideCount, allowSchedule }) {
  const count = slideCount === 'auto'
    ? `내용에 맞게 3~${Math.min(7, MAX_BODY_COUNT)}장`
    : `최대 ${slideCount}장. 내용이 충분하면 ${slideCount}장을 채우고, 모자라면 억지로 늘리지 말고 줄인다`;
  const instructions = [
    EDITORIAL_PROMPT,
    '',
    '[앱 출력 형식]',
    '구체적인 원문 정보가 부족하면 insufficient=true, missing에 필요한 정보 한 문장, 나머지는 빈 문자열·빈 배열로 응답한다. 충분하면 insufficient=false, missing은 빈 문자열이다.',
    '날짜·수치·인용은 원문대로 쓰고, 추정과 단서는 유지한다. 근거 구절은 꾸밈 없이 그대로 복사한다. 제목·CTA·캡션도 같은 사실 기준을 따른다.',
    'title 및 title_alternatives는 각각 24자·2줄 이내, cta는 30자·2줄 이내. 본문의 결말이 cta와 겹치면 결말을 cta에 둔다.',
    `slides: 본문 ${count}. basic은 약 ${limitOf('basic')}자, 긴 설명을 담는 emphasis는 약 ${limitOf('emphasis')}자 공간이다. 두 형식 모두 rows와 captions는 빈 배열이다.`,
    allowSchedule
      ? '원문에 일정 정보가 있으면 schedule을 한 장까지 쓴다. text는 비우고 rows에 항목과 일정, captions에 유의사항을 담는다.'
      : 'schedule 형식은 사용하지 않는다.',
    'caption은 3~6문장, hashtags는 #으로 시작하는 관련 태그 6~10개. 제목·CTA·캡션에는 꾸밈 기호를 쓰지 않는다. 책·신문 이름은 《 》, 작품·소제목은 〈 〉로 표기한다.',
  ].join('\n');

  return {
    instructions,
    input: `[원문]\n${source.trim()}`,
    schemaName: 'card_news',
    schema: SCHEMA,
  };
}

/** 글 길이와 안 맞는 형식 바로잡기: 짧은 강조형은 비어 보이고, 긴 기본형은 글자가 넘침 */
function fitLayout(layout, text) {
  const len = [...plainText(text)].length;
  if (layout === 'emphasis' && len <= limitOf('basic')) return 'basic';
  if (layout === 'basic' && len > limitOf('basic') * 1.3) return 'emphasis';
  return layout;
}

/** 응답을 앱에서 쓰는 형태로 정리 (빈 장 제거, 장 수 제한, 형식 보정) */
export function normalizeComposition(data) {
  const layouts = new Set(SLIDE_LAYOUTS.map((l) => l.id));
  const slides = (data.slides ?? [])
    .map((sl) => ({
      layout: fitLayout(layouts.has(sl.layout) ? sl.layout : 'basic', (sl.text ?? '').trim()),
      text: (sl.text ?? '').trim(),
      evidence: Array.isArray(sl.evidence) ? sl.evidence.filter((e) => typeof e === 'string') : null,
      rows: (sl.rows ?? []).map((r) => ({ label: (r.label ?? '').trim(), value: (r.value ?? '').trim() }))
        .filter((r) => r.label || r.value),
      captions: (sl.captions ?? []).map((c) => c.trim()).filter(Boolean),
    }))
    .filter((sl) => (sl.layout === 'schedule' ? sl.rows.length : sl.text))
    .slice(0, MAX_BODY_COUNT);
  const hashtags = (data.hashtags ?? [])
    .map((h) => h.trim().replace(/\s+/g, ''))
    .filter(Boolean)
    .map((h) => (h.startsWith('#') ? h : `#${h}`));
  return {
    insufficient: Boolean(data.insufficient),
    missing: (data.missing ?? '').trim(),
    title: (data.title ?? '').trim(),
    titleAlternatives: (data.title_alternatives ?? []).map((t) => (t ?? '').trim()).filter(Boolean).slice(0, 4),
    fileKeyword: (data.file_keyword ?? '').trim(),
    slides,
    cta: (data.cta ?? '').trim(),
    caption: (data.caption ?? '').trim(),
    hashtags,
  };
}
