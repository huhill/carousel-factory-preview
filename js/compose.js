// 원문 → 카드뉴스 구성 요청 만들기 (지시문 + 응답 형식)

import { MAX_BODY_COUNT, SLIDE_LAYOUTS } from './config.js?v=20261210111720';

const limitOf = (id) => SLIDE_LAYOUTS.find((l) => l.id === id)?.limit;

// 말투는 끝맺음과 어휘만 정함 (이야기 순서·마지막 장·캡션 규칙은 아래 공통 지시)
export const TONES = [
  {
    id: 'default',
    label: '기본',
    // 카드뉴스 에디터 톤
    guide: [
      '카드뉴스 에디터 톤. 독자에게 말을 걸듯 짧고 리듬감 있게 쓴다. 한 문장은 공백 포함 30자 안팎.',
      '끝맺음은 해요체(~해요, ~예요)를 중심으로 질문("왜일까요?")을 섞는다. 명사형("…남는 질문 하나.")이나 짧은 단언("이게 핵심.")은 강조할 때만 카드 전체에서 한두 번 쓴다. 합니다체는 쓰지 않는다.',
      '사건·변화를 나타내는 말(폭락, 발견, 상승)이나 수치·이름("300길더쯤.", "상인과 장인.")으로 문장을 끝내지 않는다. "값은 며칠 만에 폭락했죠"처럼 서술어로 맺는다. 다리 문장도 "~하는 일.", "~하는 문제."처럼 명사로 끊지 않고 문장으로 쓴다.',
      '예시: "책장을 덮으면 질문 하나가 남아요. 정의란 뭘까? 답은 생각보다 가까이에." / "읽는 데 10분. 남는 건 꽤 오래가요."',
    ].join(' '),
  },
  {
    id: 'plain',
    label: '담백하게',
    // 역사·사건·인물·문학: 다큐 내레이션처럼 담담한 ~다체
    guide: [
      '잘 쓴 논픽션이나 다큐멘터리 내레이션 톤. 감정을 설명하지 않고 사실과 장면만 담담하게 보여준다. 여운은 꾸미는 말이 아니라 짧은 문장에서 나온다.',
      '끝맺음은 평서형 ~다(~했다, ~였다, ~이다, ~않았다)로 통일하고, 가끔 명사로 끝내거나 짧게 묻는다("왜였을까."). 모두 ~다로 끝나도 되지만 "~었다"만 이어지지 않게 문장 길이와 서술어를 바꾼다. 해요체와 합니다체는 쓰지 않는다.',
      '감탄사, 이모지, 과한 꾸밈말("충격적인", "가슴 아픈")은 쓰지 않는다. 타이틀·마지막 장·캡션도 같은 톤으로, 독자에게 권할 때도 "직접 확인해 보길 권한다"처럼 쓴다.',
      '예시: "왕은 백성이 글을 모르는 것이 마음에 걸렸다. 그래서 글자를 새로 만들었다. 신하들은 반대했다."',
    ].join(' '),
  },
  {
    id: 'formal',
    label: '정중하게',
    // 회사·기관 공지, 행사, 신간
    guide: [
      '기관·출판사 공식 계정 톤. 단정하고 신뢰감 있게, 사실을 먼저 말하고 문장은 짧게 끊는다. 공문처럼 딱딱한 한자어 나열이나 지나친 높임("~하시기 바랍니다"의 반복)은 피한다.',
      '끝맺음은 합니다체(~합니다, ~입니다, ~했습니다)로 통일하고, 가끔 명사형 마무리("…일정 안내.")나 질문("무엇이 달라졌을까요?")을 섞는다. 모두 합니다체로 끝나도 되지만 서술어는 바꿔 쓴다. "~해요", "~죠"는 쓰지 않는다.',
      '타이틀·마지막 장·캡션도 같은 톤으로 쓴다. 이모지는 쓰지 않는다.',
      '예시: "올해 마지막 북토크를 12월 20일에 엽니다. 주제는 \'다시 읽는 고전\'. 신청은 선착순 30명까지 받습니다."',
    ].join(' '),
  },
  {
    id: 'casual',
    label: '가볍게',
    // 커뮤니티에서 썰 푸는 느낌. 단, 브랜드 계정에 올라가도 문제없는 선까지만
    guide: [
      '인터넷 커뮤니티에서 썰 푸는 톤. 짧게 툭툭 던지고, 아는 이야기를 무심하게 들려주듯 쓴다.',
      '끝맺음은 음슴체(~했음, ~였음, ~임, ~함, ~없음)를 중심으로 "~인 듯", "~한 거임", 명사형("…반전.")을 섞는다. 해요체와 합니다체는 쓰지 않는다. 억지로 줄여 어색한 말("먹었슴")은 만들지 않는다.',
      '유머는 무심한 한마디에서 나온다: 상황을 덤덤하게 짚는 혼잣말("본인도 당황함"), 예상을 깨는 짧은 덧붙임("물론 실패함"), 요즘 말로 바꾼 상황 설명. 세트 전체에서 2~3번만, 웃길 만한 대목에서만 쓴다. 원문에 없는 행동이나 감정을 사실처럼 지어내지 않는다.',
      'ㅋㅋ, ㄷㄷ, ㅎㅎ 같은 초성은 본문 전체에서 2~4번, 캡션에서 0~1번. 한 장에 한 번까지만 쓰고 타이틀에는 쓰지 않는다. 금방 낡는 유행어나 밈은 거의 쓰지 않는다.',
      '누군가의 죽음·범죄 피해·재난·질병·차별을 다루는 대목에서는 초성과 유머를 모두 뺀다. 이야기 전체가 그런 내용이면 음슴체만 쓰고 차분하게 전한다.',
      '욕설·비속어(초성 욕설 포함), 특정 성별·지역·세대·집단을 비하하거나 조롱하는 표현, 정치·성적 밈, 실존 인물 조롱은 절대 쓰지 않는다.',
      '마지막 장과 캡션도 같은 톤으로 쓴다(예: "이런 썰 더 보고 싶으면 / 팔로우 ㄱㄱ"). 정보는 정확하게 전한다.',
      '예시: "600년 전에 왕이 글자를 새로 만들었음. 신하들은 당연히 반대함ㅋㅋ 근데 왕은 이미 다 만들어 둔 상태였음."',
    ].join(' '),
  },
];

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['insufficient', 'missing', 'hooks', 'takeaway', 'title', 'title_alternatives', 'file_keyword', 'slides', 'cta', 'cta_alternatives', 'caption', 'hashtags'],
  properties: {
    insufficient: { type: 'boolean', description: 'true if the source lacks concrete facts for card news' },
    missing: { type: 'string', description: 'if insufficient: one sentence on the info needed; otherwise empty' },
    // 아래 순서대로 쓰므로, 소재를 먼저 고르고 나서 타이틀을 쓰게 됨 (화면에는 안 나옴)
    hooks: {
      type: 'array',
      description: 'the 3 most surprising source facts, strongest first, one sentence each',
      items: { type: 'string' },
    },
    takeaway: {
      type: 'string',
      description: 'the one sentence the story leaves the reader: a lesson or irony drawn from the whole story, not a summary of what happened (예: 직접 해 봐야 알 수 있는 것도 있다). Basis of the last body slide and the CTA',
    },
    title: { type: 'string', description: 'best thumbnail title: at most 24 characters including spaces, at most 2 lines, \\n at the break' },
    file_keyword: { type: 'string', description: 'file-name keyword: the core subject as 1–2 Korean nouns without particles (예: 감독, 재레드 다이아몬드, 정의란 무엇인가)' },
    title_alternatives: {
      type: 'array',
      description: '4 more titles in other styles, each at most 24 characters including spaces',
      items: { type: 'string' },
    },
    slides: {
      type: 'array',
      description: 'body slides (no thumbnail, no CTA)',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['role', 'evidence', 'layout', 'text', 'rows', 'captions'],
        properties: {
          role: { type: 'string', description: 'the role and single point of this slide (예: 전개 - 왜 실패했는지). Last body slide: "마무리 - takeaway"' },
          evidence: {
            type: 'array',
            description: '1–2 source passages behind this slide, each 8–60 characters copied character for character as one unbroken span. Last body slide: passages behind the lesson',
            items: { type: 'string' },
          },
          layout: { type: 'string', enum: SLIDE_LAYOUTS.filter((l) => !l.manual).map((l) => l.id) },
          text: { type: 'string', description: 'body text of basic/emphasis; empty for schedule. basic: 2–3 lines, each at most 26 characters, \\n after every sentence end' },
          rows: {
            type: 'array',
            description: 'schedule table rows; empty for other layouts',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['label', 'value'],
              properties: { label: { type: 'string' }, value: { type: 'string' } },
            },
          },
          captions: { type: 'array', description: 'notes under the schedule table; empty for other layouts', items: { type: 'string' } },
        },
      },
    },
    cta: { type: 'string', description: 'last-slide line that hands the takeaway to the reader: at most 2 lines, each at most 16 characters' },
    cta_alternatives: {
      type: 'array',
      description: '2 other last-slide options: [0] a question readers can answer at once, [1] a follow pitch',
      items: { type: 'string' },
    },
    caption: { type: 'string', description: 'Instagram post body' },
    hashtags: { type: 'array', items: { type: 'string' } },
  },
};

/**
 * @param {{source:string, slideCount:'auto'|number, tone:string, allowSchedule:boolean}} opts
 */
// 자동 제작용: 그림을 한꺼번에 맡기므로 모든 장이 함께 쓸 색을 글과 같이 정함
const PALETTE = {
  type: 'array',
  description: '5 colors shared by all images of this set, fitting the topic and mood and each other, as #RRGGBB',
  items: { type: 'string' },
};
const SCHEMA_WITH_PALETTE = { ...SCHEMA, required: [...SCHEMA.required, 'palette'], properties: { ...SCHEMA.properties, palette: PALETTE } };

// ── 요즘 이야기 연결 ───────────────────────────
// 원문(옛 이야기·개념)을 요즘 독자의 일과 잇는 후보를 AI 가 제안 → 사람이 확인해 고르면 구성 자료로 붙임

export const LINK_RELATIONS = {
  source: '원문 속 사례',
  same: '같은 현상',
  belief: '뒤집을 흔한 생각',
  analogy: '다른 분야 비유',
};

const LINK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['core', 'heavy', 'none', 'links'],
  properties: {
    core: { type: 'string', description: '원문이 결국 말하는 핵심 주장 한 문장. 사실 요약이 아니라 이 이야기가 독자에게 주는 의미. 원문에 반전이 있으면 반전 뒤의 결론' },
    heavy: { type: 'boolean', description: '학살·전쟁·참사·중대 범죄의 피해와 고통 자체가 원문의 주제면 true. 그런 일이 배경일 뿐이고 핵심이 원리·생각법·발견이면 false' },
    none: { type: 'boolean', description: '핵심 주장에 맞게 억지 없이 이어지는 요즘 이야기가 없으면 true' },
    links: {
      type: 'array',
      description: '요즘 이야기 후보 0~3개 (none 이면 빈 배열). 좋은 순서로',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['relation', 'title', 'story', 'why', 'check'],
        properties: {
          relation: { type: 'string', enum: Object.keys(LINK_RELATIONS), description: 'source=원문에 이미 나온 요즘 사례, same=같은 현상이 오늘 일어나는 일, belief=원문이 뒤집는 흔한 생각을 보여 주는 요즘 일, analogy=다른 분야에서 빌려온 비슷한 구조' },
          title: { type: 'string', description: '후보 이름. 공백 포함 20자 이내' },
          story: { type: 'string', description: '카드에 쓸 요즘 이야기의 사실 2~4문장. 널리 확인된 사실만' },
          why: { type: 'string', description: '이 요즘 이야기가 원문의 핵심 주장을 어떻게 받치는지 한 문장' },
          check: { type: 'string', description: '사람이 확인해야 할 부분(연도·수치·이름 등). 없으면 빈 문자열' },
        },
      },
    },
  },
};

export function buildLinkRequest({ source }) {
  const instructions = [
    '너는 한국어 인스타그램 지식 카드뉴스 에디터다. 사용자가 준 원문(옛 이야기, 실험, 개념 등)을 요즘 독자가 겪거나 듣는 일과 잇는 "요즘 이야기" 후보를 고른다.',
    '고른 후보는 카드뉴스의 첫 장(훅)과 마지막 장에 쓰인다. 요즘 이야기로 시작해 원문 이야기로 들어갔다가 다시 요즘으로 돌아오는 구성이다. 이야기의 중심과 결론은 언제나 원문이다.',
    '',
    '[먼저 할 일]',
    '- core: 원문이 결국 말하는 핵심 주장을 한 문장으로 정한다. 주제어나 사실 요약이 아니라, 이 이야기가 독자에게 주는 의미다(예: 세균을 마신 의사 → "헬리코박터가 궤양의 원인이다"가 아니라 "모두가 믿던 상식도 직접 확인하면 뒤집힐 수 있다"). 원문에 반전이 있으면 반전 뒤의 결론이 핵심이다 '
      + '(예: 38명의 목격자 이야기라면 "방관자 효과"가 아니라 "38명이 지켜만 봤다는 이야기는 부풀려졌고, 사람들은 생각보다 자주 나선다").',
    '- heavy: 학살·전쟁·참사·중대 범죄의 피해와 고통 자체가 원문의 주제면 true(예: 아이히만 재판, 라듐 노동자의 피해). 전쟁·사고가 배경일 뿐이고 핵심이 원리·생각법·발견이면 false(예: 전쟁 중 폭격기 자료로 설명한 생존자 편향). heavy 는 사용자에게 주의를 알리는 표시일 뿐, 후보를 막지 않는다.',
    '',
    '[후보 고르는 기준]',
    '- 모든 후보는 core 를 받쳐야 한다. 주제어만 같고 core 와 다른 말을 하는 이야기는 고르지 않는다.',
    '- 좋은 순서:',
    '  1) same: 원문과 같은 현상·원리가 오늘 실제로 일어나는 일. 예: 숫자를 푸는 줄 알았던 말 한스 → 늑대 대신 눈 덮인 배경을 보고 정답을 맞힌 AI. 가장 좋은 연결이다.',
    '  2) belief: core 가 흔한 생각을 뒤집는 이야기라면, 그 흔한 생각을 요즘 사람들이 실제로 말하거나 겪는 장면. 카드는 이 장면으로 열고 원문으로 뒤집는다. '
      + '예: 튤립 광풍이 과장됐다는 원문 → "코인이 폭락하면 튤립 이야기가 꼭 나온다". core 가 무언가를 뒤집는 이야기면 belief 후보를 꼭 하나 넣는다.',
    '     belief 의 story 에는 원문이 뒤집는 구체적인 주장을 그대로 담는다(예: "투기 열풍의 경고로 소환된다"가 아니라 "튤립 투기로 온 나라가 전 재산을 잃고 경제까지 무너졌다는 이야기가 따라붙어요"). 원문이 반박하는 부분이 여럿이면 모두 담는다.',
    '  3) source: 원문 안에 이미 나온 요즘 사례. 후보에 넣되, 원문의 결론이나 반전을 보여 주는 근거(예: 통념을 뒤집은 연구 결과)는 첫 장에 쓰면 반전이 미리 드러나므로 후보로 쓰지 않는다.',
    '  4) analogy: 다른 분야에서 빌려온 비슷한 구조. 이야기가 두 갈래로 나뉘기 쉬우므로 1~3이 없을 때만, 1개까지.',
    '- 원문에 없는 오늘의 일(same, belief)을 적어도 하나는 찾아본다. 원문 속 사례만으로 후보를 채우지 않는다.',
    '- heavy 가 true 여도 후보는 평소처럼 낸다(판단은 사용자가 한다). 같은 무게의 오늘 일(예: 같은 종류의 피해를 다루는 오늘의 제도나 재판)을 앞 순서에 두고, 일상 장면 후보는 그 뒤에 둔다.',
    '- 원문 안에 이미 나온 요즘 사례는 heavy 와 상관없이 후보에 넣는다.',
    '- 희생자가 있는 실제 참사·사고·범죄(예: 국내외 대형 참사, 특정 피해자가 있는 사건)는 원문이 바로 그 일을 다루는 게 아니면 후보로 쓰지 않는다. 남의 비극을 다른 이야기의 소재로 쓰지 않는다.',
    '- 독자가 "어, 이거 요즘 그 일이네" 할 만한 것: 이름이 있는 사건·서비스·연구나 누구나 겪어 본 구체적인 장면. 일반적인 현상 설명("팀은 선수가 바뀌어도 같은 팀이다")은 고르지 않는다.',
    '- 한국 독자가 바로 알아볼 만한 것을 우선한다(국내 서비스·생활·뉴스, 또는 세계적으로 널리 알려진 일). 해외의 좁은 사례는 설명이 길어지므로 뒤로 둔다.',
    '- story 첫 문장은 카드 첫 장을 열 수 있는 장면이나 사건으로 쓴다(설명으로 시작하지 않는다). story 에 core 와 다른 결론이나 조언("~하면 된다")을 넣지 않는다.',
    '- 후보는 2~3개를 목표로 하고, 서로 분야가 달라야 한다. core 에 맞는 후보가 정말 1개뿐이면 1개만 낸다. 억지 후보로 개수를 채우지 않는다.',
    '',
    '[사실]',
    '- 원문에 없는 요즘 이야기는 너의 지식에서 가져오므로, 널리 확인된 사실만 쓴다. 기억이 흐린 연도·수치·인물·기관 이름은 쓰지 않거나 check 에 적는다.',
    '- 특정 회사·인물을 깎아내리거나 확인되지 않은 사건을 단정하지 않는다. 최근 1~2년 사이의 일은 바뀌었을 수 있으니 check 에 적는다.',
    '- story 는 카드에 바로 쓸 수 있게 쉬운 말로, 해요체로 쓴다.',
  ].join('\n');
  return { instructions, input: `[원문]\n${source.trim()}`, schemaName: 'modern_links', schema: LINK_SCHEMA };
}

export function normalizeLinks(data) {
  const links = (data?.links ?? [])
    .map((l) => ({
      relation: LINK_RELATIONS[l.relation] ? l.relation : 'same',
      title: (l.title ?? '').trim(), story: (l.story ?? '').trim(), why: (l.why ?? '').trim(), check: (l.check ?? '').trim(),
    }))
    .filter((l) => l.title && l.story)
    .slice(0, 3);
  return { core: (data?.core ?? '').trim(), heavy: Boolean(data?.heavy), none: Boolean(data?.none) || !links.length, links };
}

// 사용자가 직접 적은 연결 방향 → 후보 하나로 다듬기
const REFINE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['core', 'relation', 'title', 'story', 'why', 'check', 'conflict'],
  properties: {
    core: { type: 'string', description: '원문이 결국 말하는 핵심 주장 한 문장. [원문의 핵심 주장]이 주어졌으면 그대로 옮긴다' },
    relation: { type: 'string', enum: ['same', 'belief', 'analogy'], description: 'same=같은 현상, belief=원문이 뒤집는 흔한 생각, analogy=다른 분야 비유' },
    title: { type: 'string', description: '후보 이름. 공백 포함 20자 이내' },
    story: { type: 'string', description: '카드에 쓸 요즘 이야기 2~4문장. 사용자가 적은 사실을 바탕으로, 해요체' },
    why: { type: 'string', description: '이 이야기가 원문의 핵심 주장을 어떻게 받치는지 한 문장' },
    check: { type: 'string', description: '사용자가 적지 않았는데 너의 기억으로 채운 사실(연도·수치·이름·책 내용 등)과 확인할 점. 없으면 빈 문자열' },
    conflict: { type: 'string', description: '사용자가 원한 연결이 원문의 핵심 주장과 부딪치면 어떻게 부딪치는지와 권하는 방향 한 문장. 없으면 빈 문자열' },
  },
};

export function buildRefineRequest({ source, hint, core }) {
  const instructions = [
    '너는 한국어 인스타그램 지식 카드뉴스 에디터다. 사용자가 원문과 이어 붙이고 싶은 "요즘 이야기"의 방향을 직접 적었다. 이것을 카드 첫 장에 쓸 후보 하나로 다듬는다.',
    '카드는 이 이야기로 시작해 원문으로 들어갔다가 다시 돌아와 원문의 핵심으로 맺는다.',
    '',
    '[다듬는 법]',
    '- core: [원문의 핵심 주장]이 주어졌으면 그대로 옮긴다. 정해지지 않았으면 원문이 결국 말하는 핵심 주장을 한 문장으로 먼저 정한다. 사실 요약이 아니라 독자에게 주는 의미이고(예: 세균을 마신 의사 → "모두가 믿던 상식도 직접 확인하면 뒤집힐 수 있다"), 원문에 반전이 있으면 반전 뒤의 결론이다. 아래 판단은 모두 이 core 를 기준으로 한다.',
    '- 사용자가 고른 소재(장면·사건·책·인물)와 방향을 바꾸지 않는다. 다른 소재로 바꾸거나 새 소재를 더하지 않는다.',
    '- 사용자가 적은 사실은 그대로 살린다. 사용자가 적지 않은 사실(연도·수치·책 내용·인물의 말)은 널리 확인된 것만 쓰고, 쓴 것은 모두 check 에 적는다. 기억이 흐리면 쓰지 않는다.',
    '- 책·저자만 적고 내용을 적지 않았으면, 그 책에서 원문의 핵심과 가장 잘 맞는 핵심 개념이나 대표 주장 하나를 골라 story 에 구체적으로 쓴다. 책에서 널리 알려진 용어·개념은 그 이름까지 쓴다(예: 치알디니 『설득의 심리학』 → "사회적 증거"). '
      + '책 제목만 소개하거나 "책을 펼쳐요", 질문으로 내용을 피하지 않는다. 쓴 개념은 check 에 "책 속 개념: …"으로 적는다. 책 속 수치·연도·실험 결과·직접 인용은 확실하지 않으면 쓰지 않는다.',
    '- 사용자가 관계를 적었으면("같은 현상", "뒤집기", "비유" 등) 그 관계를 relation 으로 한다. 적지 않았으면 원문의 핵심 주장을 가장 잘 받치는 관계를 고른다. '
      + '원문이 흔한 생각을 뒤집는 이야기인데 사용자의 소재가 그 흔한 생각을 보여 주는 장면이면 belief 다(예: 모두 방관했다는 이야기가 과장됐다는 원문 + 단톡방에서 아무도 답하지 않는 장면 → belief).',
    '- 사용자가 고른 관계로 쓰면 결론이 원문의 핵심과 부딪칠 때(예: 원문은 "사람들은 생각보다 자주 나선다"인데 단톡방 침묵을 같은 현상으로 쓰면 "사람이 많으면 안 나선다"가 결론처럼 보인다) conflict 에 그 점과 권하는 관계를 적는다. relation 은 사용자의 뜻을 따른다.',
    '- story 는 2~4문장, 첫 문장은 카드 첫 장을 열 수 있는 장면이나 사건으로 쓴다. 책·저자라면 "OO의 책 『…』에는 이런 이야기가 나와요"처럼 독자가 바로 알아듣게 연다. story 에 원문과 다른 결론이나 조언을 넣지 않는다.',
    '- belief 면 story 에 원문이 뒤집는 구체적인 주장을 담는다.',
    '- 쉬운 말, 해요체.',
  ].join('\n');
  const input = `[원문]\n${source.trim()}\n\n[원문의 핵심 주장]\n${(core || '(정해지지 않음. 원문에서 직접 판단)').trim()}\n\n[사용자가 적은 요즘 이야기 방향]\n${hint.trim()}`;
  return { instructions, input, schemaName: 'modern_refine', schema: REFINE_SCHEMA };
}

export function normalizeRefined(data, hint) {
  return {
    core: (data?.core ?? '').trim(),
    relation: LINK_RELATIONS[data?.relation] ? data.relation : 'same',
    title: (data?.title ?? '').trim() || '직접 고른 이야기',
    story: (data?.story ?? '').trim(),
    why: (data?.why ?? '').trim(),
    check: (data?.check ?? '').trim(),
    conflict: (data?.conflict ?? '').trim(),
    direction: hint.trim(),
  };
}

const RELATION_GUIDE = {
  source: `It is a present-day case already in the source. Open and close with it; add no other modern case.`,
  same: `It is the same phenomenon happening today. Show it on the first slide, show its roots through the source, then return to it on the last slide.`,
  belief: `It is a common belief the source overturns. Raise it on the first slide the way people say it ("흔히 이렇게들 말하죠"), then overturn it with the source. `
    + `Every belief the cards refute must be stated once before its counter-evidence appears (to write "경제가 무너진 흔적은 없었다", first write "경제까지 무너졌다고들 하죠"). If it does not fit on the first slide, add a slide showing the commonly told story right before the evidence. `
    + `Close on the overturned conclusion (the source's core); never drift back to the common belief's conclusion or advice.`,
  analogy: `It is a similar structure from another field. Mention it briefly on the first slide and go straight into the source. On the last slide tie the two together in one sentence and close on the source's conclusion.`,
};

/** 고른 요즘 이야기를 원문 뒤에 붙일 자료 (사실 대조에도 같이 씀) */
export function modernBlock(modern) {
  if (!modern?.story) return '';
  return `\n\n[연결할 요즘 이야기 · 사용자가 확인한 자료]\n${modern.story.trim()}`;
}

/** 요즘 이야기로 시작할 때 요청마다 바뀌는 줄 (<request_settings> 안에 들어감) */
const MODERN_SETTINGS = (modern) => [
  modern === 'source'
    ? `- modern_start: from the source. If the source contains a present-day case (today's tech, society or daily life showing the same principle), follow <modern_start> with it. If it has none, ignore <modern_start> and write normally.`
    : `- modern_start: the "[연결할 요즘 이야기]" block in the input is material the user has verified. Use it as evidence just like the source (evidence may copy its passages). Add no present-day facts that are not in it.`,
  ...(modern?.direction ? [`- Direction the user chose: ${modern.direction}`, `  Follow it (what to open with, how to bridge and close). But close on the source's core claim, and use no fact from the direction that is not in "[연결할 요즘 이야기]".`] : []),
  ...(modern !== 'source' && modern?.core ? [`- Core claim of the source: ${modern.core}`, `  takeaway must be this core claim, reworded to reach today's reader. A conclusion or advice found only in the modern story can never be the takeaway, the last slide or the cta.`] : []),
  ...(modern !== 'source' ? [`- Relation of the modern story to the source: ${LINK_RELATIONS[modern.relation] ?? LINK_RELATIONS.same}. ${RELATION_GUIDE[modern.relation] ?? RELATION_GUIDE.same}`] : []),
];

// 지시문은 영어 규칙 + 한국어 예시. 모든 요청에서 같은 부분을 앞에 두고(캐시), 요청마다 바뀌는 줄은 맨 끝 <request_settings> 로
const RULES = `You are an editor of Korean Instagram card news. Build the card-news script only from the source the user gives. Write every output text in natural Korean.
Rules are in English. Quoted Korean is example text: learn the pattern, never copy the words.

<insufficient>
- If the source is only a topic or a one-line request, or has almost no concrete facts (content, cases, dates, people, numbers) to fill the cards: insufficient = true and missing = one sentence on what is needed. Then title, takeaway, cta, caption = "" and hooks, slides, cta_alternatives, hashtags = [].
- Never write notes like "정보가 부족하다" inside the title, body or CTA.
- Otherwise insufficient = false and missing = "".
</insufficient>

<plan> Decide these before writing.
- hooks: the 3 most surprising facts in the source, strongest first. The title uses the strongest.
- takeaway: the one sentence the story leaves the reader. A lesson or irony from the whole story, not a summary of facts.
  Good: 직접 세균을 마신 의사 → "직접 해 봐야 알 수 있는 것도 있다"; 비판하려고 만든 비유가 유명해진 이야기 → "비판하려고 든 고양이가 그 이론의 아이콘이 됐다".
  Bad: "기록은 더 긴 이야기를 들려준다" (vague), "세균의 이름은 헬리코박터였다" (a fact reveal), "인물과 개념은 별개일까?" (dodges with a question), "치료가 세균이라는 원인을 겨냥하게 됐다" (only retells what happened), and lines that fit any story ("포기하지 마세요", "생각의 전환이 중요해요"). Invent no facts.
  Test: if the sentence only retells what happened, it is a summary. Ask what the story teaches or what is ironic about it, and write that.
- For each slide decide its role and evidence first, then write. Not every role is needed.
</plan>

<title>
- The thumbnail title must stop a scrolling thumb. At most 24 characters including spaces, at most 2 lines (break with \\n).
- Not a summary. Pick the style that fits the source best: question (the reader wants the answer), number (from the source), twist (an unexpected fact), contrast (before and after, common belief and reality), quote (a striking line from the source).
- Use concrete people, objects, numbers and actions from the source instead of vague words ("놀라운 이야기", "숨겨진 비밀"). Leave one thing to wonder about; do not give the answer.
- No question the body never answers, no clickbait beyond the facts.
- title_alternatives: 4 more, each different from the title and from each other in material or style (not word swaps). Same rules.
</title>

<slides>
Selection
- One message per slide. The slide count is in <request_settings>. Decide by the number of scenes needed to deliver the core, not by the length of the source.
- Cut side branches: anecdotes, details and extra cases that do not support the takeaway or the key scenes (anything that makes a reader ask "why is this here?"). When space runs short, cut those first (a person's age or origin, trivia); keep comparison targets, key numbers, concrete scenes and twists. Do not add facts the story does not need (e.g. that a thought experiment was never actually run) just to fill a slide.
- Give unfamiliar amounts or dates a sense of scale with comparisons that are in the source (wages of the time, how many years later).

First body slide
- Someone hearing the topic for the first time must be able to step in. Carry on the curiosity the title opened by showing a tense or strange scene (a problem, an unexpected act, a gap between numbers), with when and where folded briefly into that sentence. Never open with a slide that only introduces an era, place or system: not "1840년대 빈 병원의 두 병동" but "산모들이 의사가 맡은 병동을 피하려 했다". A scene or result shown early here is not repeated later.
- Do not bring in people or terms as if the reader knows them. Do not repeat the title or reveal its answer yet.

Order and flow
- Order so the reader follows out of curiosity. Event or discovery: situation → attempts or clues → what was found → aftermath. Concept: familiar scene → concept → example → us today. Other texts: whatever fits. The title's answer must appear in the second half.
- Introduce people, groups and comparison targets before they matter. For a study or experiment, say who examined what before the results; with several results, say what each one measured.
- When changing topic or going back, say briefly what it is about. Start with "하지만" only when contradicting the previous slide. Make every "그" or "이것" point to something already shown, and give a short gloss to people and terms on first mention.
- No slide without new content, no slide restating the previous one, no slide of only feelings or lessons (except the last body slide). No forced questions or teasers ("과연 그 결과는?") at the end of slides.
- Do not cram leftover content into the last body slide.

Last body slide (role "마무리 - takeaway")
- Lines 1–2 compress the whole story to support the lesson: set the beginning against the end in one sentence instead of reusing earlier predicates (e.g. "살리는 방법을 찾았지만, 받아들여지기까지는 더 오래 걸렸어요"). The last line is the takeaway, short and firm.
- Do not reuse the previous slide's sentences, facts or result sentence (e.g. "받아들이지 않았어요"). If the previous slide already sounds like the lesson, keep it to facts and save the lesson for here.
- No new information here (a first-time fact, method, person or case, a name reveal, remaining exceptions or caveats, awards); put it earlier or cut it. Do not end vaguely (a question, "논쟁 중", "~로 봐요").
</slides>

<notice> For events, notices and products: texts that tell readers to apply, join, buy or use something. Book or research introductions whose content is itself a story follow the normal story order above.
- Name what it is (the book, product or service name, what changes) within the first two body slides, not only in the caption.
- Include everything needed to act: date and time, place, audience, price, period, method, what changes and what is inconvenient. One or two hook slides at the front are enough.
- If there is a schedule slide, the table info (date, place, audience, price, how to apply) and the caption notes live only in the table. Text slides before it say what it is and why it is worth it (what changes, what you get); do not list table info again. Exception: the first slide of a maintenance or outage notice may say when it stops.
- If there is a schedule slide, it is the last body slide; no lesson or feeling slide after it. Without one, the last body slide briefly says what the reader gains (why come or use it). The takeaway rules for the last body slide do not apply to these texts.
- Maintenance, change or outage notices: the first slide states plainly what stops and when. No tension scene, no question.
</notice>

<layout>
- "basic" (almost every slide): 2–3 lines, about 75 characters in total. Each line about 20 characters including spaces, never more than 26.
  Break lines (\\n) where sentences end; if a sentence runs well past 24 characters, break once more at a comma or a natural pause. A finished sentence never shares a line with the next one ("손을 씻게 했어요. 사망률은" ✗): when a sentence ends, start a new line. Never leave only the subject on a line ("거래자는 / 대부분 상인이었죠" ✗) or push just the last word to the next line.
  If it does not fit in 3 lines, do not write longer: split it into two slides, or drop less important content if the slide count is full. Two points (cause and effect, a number and its meaning) mean two slides. Give the most surprising fact its own slide so other explanation does not bury it.
- "emphasis": only for text that reads badly when split, such as a book passage or quotation. 0–1 per set, at most 120 characters. Never just because an explanation is long.
- "schedule": only when <request_settings> allows it and the source has event or schedule info (date, place, audience, how to apply); 1 slide. text = "". rows: label is a 2–5 character noun (일시, 장소, 대상, 신청방법), value is the source info as written, with any sub-note after \\n. Notes go in captions, one sentence each.
- basic and emphasis: rows = [] and captions = [].
</layout>

<cta> cta and cta_alternatives are the 3 options for the last slide. Each at most 2 lines (break with \\n), each line at most 16 characters including spaces. The logo is added separately.
- cta hands the takeaway to the reader. First try to turn the takeaway into a small everyday action with a visible what and when: "직접 해 봐야 안다" → "미뤄 둔 그 일, / 오늘 직접 해 보세요"; "모르는 사이 신호가 샌다" → "오늘 대화에서 / 내 표정을 살펴보세요".
- These are not actions: prompts with a vague object or that fit any post ("이 이야기를 살펴보세요", "생각해 보세요", "~을 떠올려 봐요", "당연하게 믿던 것을 확인해 봐요").
- If no concrete action comes to mind, cta is a choice question readers can answer right away in a comment (then cta_alternatives[0] is a question on different material). cta is never a follow pitch.
- cta_alternatives[0]: a question readers can answer at once: what would you do in that situation, which of two would you pick ("당신은 나갈 건가요, / 남을 건가요?"). Not a quiz about the content ("무엇을 바꿨을까요?").
- cta_alternatives[1]: a follow pitch that names this topic or field. No made-up "next episode".
- Use only material that appears in the body (not side branches you cut). Do not reuse the frame "~가 더 궁금하다면?" every time; put this story's material in. Never recommend dangerous acts (e.g. drinking bacteria).
- Event, notice and product texts: all three guide the next action (apply, join, buy, use) with what the source says, and each carries a different action or piece of info (e.g. how and when to apply / a perk / save it or share it with someone to go with). Never one sentence frame with swapped words. Book or research introductions: cta leads to the book or product; cta_alternatives follow the general rule ([0] choice question, [1] follow pitch).
</cta>

<caption>
- caption: the Instagram post body. 3–6 sentences, a blank line between paragraphs, 0–3 emoji.
- It must work as a story on its own, with concrete facts from the source. Never point to the cards or say they were summarized ("카드에서 확인해 보세요", "함께 짚어봤어요" ✗).
- End on the same lesson or irony as the last body slide, reworded for the caption, not copied. No forced question.
- hashtags: 6–10 related tags, each starting with #, no spaces.
</caption>

<facts>
- Facts (dates, numbers, names, places, perks, book passages) come only from the source. If unsure, leave it out. The caption too.
- Write numbers exactly as in the source; never calculate or round to make new ones. Put quotation marks only around words that are in the source.
- Do not turn "추정", "~로 알려졌다" or "일부" into certainty or widen it to all. Add no cause or effect that is not in the source, and no "최초", "유일" or "최고".
</facts>

<style>
- Tone: follow 말투 in <request_settings>. Examples in the tone guide show style only; never reuse their content or sentences. Other examples in these rules are in 해요체, but write in the chosen tone.
- Reword freely; never copy source sentences. Keep sentences short; unpack chains of Sino-Korean nouns, passives and long noun phrases.
- Never repeat the same content on several slides.
- Vary sentence endings: never the same ending more than two sentences in a row. If the tone fixes one ending style, the tone wins; never write an awkward sentence just to vary. What sounds natural read aloud comes first.
- Never use these AI clichés: "~에 대해 알아보겠습니다", "알아볼까요", "다양한", repeated "~할 수 있습니다", "~것입니다", "결론적으로", "이처럼", "주목할 만합니다", "함께 살펴보겠습니다", "~의 중요성", overused "놓치지 마세요".
- Titles of works follow the Korean standard punctuation rules: books and newspapers in 《 》 (《정의란 무엇인가》, 《한겨레》); chapters, songs, paintings, films, performances, company and law names in 〈 〉 (〈별 헤는 밤〉, 〈기생충〉). Convert titles that the source wrapped in 『 』, 「 」 or quotation marks; keep quotation marks for quoted speech. Same in title, body, CTA and caption; no brackets in hashtags.
- No emphasis or markdown marks (==, **, __, # headings) in the title, body or CTA; the user adds emphasis. Only inside a schedule value may a name that must stand out be wrapped as **이름**.
</style>

<final_check> Before answering, count and fix anything that fails:
- title and every title_alternatives item: at most 24 characters including spaces (count them, \\n excluded), at most 2 lines.
- every basic text: at most 3 lines, every line at most 26 characters. Every sentence end (., ?, !) is followed by \\n or the end of the text; no line holds the end of one sentence and the start of the next.
- cta and both cta_alternatives: at most 2 lines, every line at most 16 characters.
- a schedule slide, if any, is the last body slide.
- takeaway (and the last line of a story's last body slide) is a lesson or irony, not a retelling of what happened and not a hedge ("확실하지 않다").
- cta is a concrete action with a visible what and when, or a choice question with clear options (A or B). Never a vague prompt ("생각해 보세요", "~을 떠올려 봐요", "어떻게 생각하나요?").
- every evidence item appears in the source (or "[연결할 요즘 이야기]") exactly as written.
</final_check>
`;

/** 요즘 이야기로 시작할 때의 고정 규칙 (모든 요즘 이야기 요청에서 같음 → 캐시) */
const MODERN_RULES = `
<modern_start> Applies only when <request_settings> has a modern_start line.
- Order: the first body slide opens on the present-day scene. From the second slide, enter the source story ("이 일은 100여 년 전 베를린의 말 한 마리에서 이름을 땄어요"). After the source story unfolds, the last body slide comes back to the present and closes on the takeaway.
- The second slide (first source slide) must start with a bridge sentence that takes over from the first slide. Never start it straight with an era or place ("1943년", "제2차 세계 대전 당시") or a work title.
  If both stories share an object (a cat, tulips), bridge with it ("이 고양이는 1935년 논문에서 왔어요"). If only the principle is shared, first name that principle in plain words, then move to the source (창업 성공담 → "안 보이는 쪽을 놓치는 실수. / 80여 년 전 폭격기 조사에도 / 같은 함정이 있었어요"; 면접 뒤 평가 → "남의 시선에 갇힌 사람들, / 사르트르는 이 장면을 / 지옥으로 그렸어요"). Even if the principle's name (e.g. 생존자 편향) only comes at the end of the source, the bridge may use a plain gloss instead of the name.
- The second slide holds only the bridge and the start of the story (when, where, what happened). Move several numbers, conditions or background details to the next slide.
- If the first slide ends with a question, it must point to the source story on the next slide, and the next slide must answer it.
- The modern story uses only 2 slides: the first and the last. Middle slides cover only the source. Key source scenes (how it happened, the twist, decisive numbers) each get their own slide; never squeeze them into one line.
- If the source already has a present-day case, do not add a second one; open and close with the chosen modern story only.
- If the modern story has its own outcome or twist (e.g. a study that spread widely and was later re-examined), close it in one line on the last slide. Do not raise it and forget it.
- title: a curiosity that links the modern story and the source ("AI도 속은 / 100년 전 말의 속임수"). Titles about only one side are fine as alternatives.
- The last slide starts by coming back to the first slide's present-day scene. Do not repeat the previous slide's sentence or conclusion, and do not re-summarize earlier facts ("폭락은 사실이지만 붕괴는 과장이에요" was already said earlier). Close with a lesson one step further about what the story says about the present-day scene (튤립 → "극적인 이야기일수록 / 부풀려져 전해지곤 해요"). Write the takeaway at this level too.
- cta is not a follow pitch (that is already cta_alternatives[1]). cta is a small act, doable right after reading, that lets the reader test the takeaway in the first slide's present-day scene, with a visible what and when. `
  + `Patterns: 단톡방 장면 + "사람들은 생각보다 자주 나선다" → "오늘 단톡방 부탁에 / 먼저 답해 보세요"; 재택근무 기록 장면 + "보일지 모른다는 생각이 나를 단속한다" → "오늘 일하며 / 의식한 시선을 세어 봐요"; 드라마 속 비유 + "유명한 비유도 원래 뜻은 다르다" → "익숙한 비유 하나, / 원래 뜻을 찾아봐요". Use the material of this card's own present-day scene, not the examples.
</modern_start>
`;

/**
 * @param modern  null | 'source'(원문 속 요즘 이야기로) | { story, relation, core } 사용자가 고른 요즘 이야기
 */
export function buildComposeRequest({ source, slideCount, tone, allowSchedule, withPalette = false, modern = null }) {
  const toneGuide = (TONES.find((t) => t.id === tone) ?? TONES[0]).guide;
  const linked = modern && modern !== 'source';
  const count = slideCount === 'auto'
    ? `${linked ? 4 : 3}–${Math.min(8, MAX_BODY_COUNT)} as the content needs${linked ? ' (including the 2 modern-story slides)' : ''}. Use as many as the scenes and evidence need; never pad or cut to hit a number.`
    : `at most ${slideCount}. Fill all ${slideCount} if the content is enough; if not, use fewer rather than padding.`;
  const instructions = RULES + (modern ? MODERN_RULES : '') + [
    '',
    '<request_settings>',
    `- Body slide count: ${count}`,
    allowSchedule ? '- Schedule slide: allowed' : '- Schedule slide: not allowed',
    `- 말투 (tone): ${toneGuide}`,
    ...(modern ? MODERN_SETTINGS(modern) : []),
    '</request_settings>',
  ].join('\n');

  return {
    instructions,
    input: `[원문]\n${source.trim()}${modernBlock(modern)}`,
    schemaName: 'card_news',
    schema: withPalette ? SCHEMA_WITH_PALETTE : SCHEMA,
  };
}

/** 글 길이와 안 맞는 형식 바로잡기: 짧은 강조형은 비어 보이고, 긴 기본형은 글자가 넘침 */
function fitLayout(layout, text) {
  const len = [...text].length;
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
    ctaAlternatives: (data.cta_alternatives ?? []).map((t) => (t ?? '').trim()).filter(Boolean).slice(0, 2),
    caption: (data.caption ?? '').trim(),
    hashtags,
    palette: (data.palette ?? []).filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 5),
  };
}
