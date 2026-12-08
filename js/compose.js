// 원문 → 카드뉴스 구성 요청 만들기 (지시문 + 응답 형식)

import { plainText } from './render.js?v=20261208131716';
import { MAX_BODY_COUNT, SLIDE_LAYOUTS } from './config.js?v=20261208131716';

const limitOf = (id) => SLIDE_LAYOUTS.find((l) => l.id === id)?.limit;

// 말투마다 섞어 쓸 끝맺음을 여러 개 주고(한 가지 어미로 고정되지 않게), 예시도 끝맺음이 섞인 문장으로
export const TONES = [
  {
    id: 'default',
    label: '기본',
    // 카드뉴스 에디터 톤
    guide: [
      '카드뉴스 에디터 톤. 독자에게 말을 걸듯 짧고 리듬감 있게 쓴다. 한 문장은 공백 포함 30자 안팎.',
      '끝맺음은 해요체(~해요, ~예요), 명사형("…남는 질문 하나."), 짧은 단언("이게 핵심."), 질문("왜일까요?")을 섞어 쓴다. 합니다체는 쓰지 않는다.',
      '예시: "책장을 덮으면 질문 하나가 남아요. 정의란 뭘까? 답은 생각보다 가까이에." / "읽는 데 10분. 남는 건 꽤 오래가요."',
    ].join(' '),
  },
  {
    id: 'friendly',
    label: '친근하게',
    guide: [
      '친구가 다정하게 추천하는 톤. 부드럽고 따뜻하게, 과한 감탄이나 이모지 남발은 하지 않는다.',
      '끝맺음은 해요체, 청유("같이 볼까요?"), 공감 질문("그럴 때 있죠?"), 명사형("오늘의 추천 한 권.")을 섞어 쓴다.',
      '예시: "요즘 마음이 복잡했다면? 이 책부터 펼쳐봐요. 생각보다 어렵지 않아요. 한 장씩, 같이 넘겨볼까요?"',
    ].join(' '),
  },
  {
    id: 'formal',
    label: '정중하게',
    guide: [
      '기관·출판사 공식 안내 톤. 단정하고 신뢰감 있게, 사실을 먼저 말하고 문장은 짧게 끊는다. 공문처럼 딱딱한 한자어 나열은 피한다.',
      '끝맺음은 합니다체(~합니다, ~입니다)를 중심으로, 가끔 명사형 마무리("…일정 안내.")나 질문형("무엇이 달라질까요?")을 섞는다. 너무 가벼워지지 않게 섞는 횟수는 적게.',
      '예시: "올해 마지막 북토크를 12월 20일에 엽니다. 주제는 \'다시 읽는 고전\'. 신청은 선착순 30명까지 받습니다."',
    ].join(' '),
  },
  {
    id: 'casual',
    label: '가볍게',
    // 커뮤니티 썰체(더쿠·인스티즈 글 느낌). 단, 브랜드 계정에 올라가도 문제없는 선까지만
    guide: [
      '인터넷 커뮤니티 썰 푸는 글 톤. 짧게 툭툭 끊고 리듬감 있게.',
      '끝맺음은 음슴체(~했음, ~임, ~함), 명사형("…반전."), "~인 듯", "~한 거임", 짧은 반응("실화냐", "레전드")을 섞어 쓴다.',
      'ㅋㅋ, ㄷㄷ, ㄹㅇ, ㅎㅎ 같은 초성 리액션을 장마다 1~2번은 자연스럽게 넣는다(문장 끝이나 반전 직후). 널리 알려진 밈·유행어도 가볍게 섞을 수 있다.',
      '욕설·비속어(초성 욕설 포함), 특정 성별·지역·세대·집단을 비하하거나 조롱하는 표현, 정치·성적 밈, 실존 인물 조롱은 절대 쓰지 않는다.',
      '가볍게 쓰더라도 정보는 정확하게 전달한다. 캡션과 해시태그도 같은 톤으로 쓴다.',
      '예시: "600년 전에 한 왕이 글자를 새로 만들었음. 근데 그냥 만든 게 아님ㅋㅋ 입 모양을 그대로 본떠서 만듦. 이게 지금 우리가 쓰는 한글임 ㄹㅇ 레전드"',
    ].join(' '),
  },
  {
    id: 'saveworthy',
    label: '저장각',
    // 인스타 정보 계정 톤: 저장·공유하고 싶게
    guide: [
      '인스타그램 정보 계정 톤. 친근하고 가볍게, 저장하고 친구에게 공유하고 싶게 쓴다.',
      '끝맺음은 해요체와 음슴체를 섞고, "~잖아요?", "~각", "~포인트" 같은 인스타식 표현을 자연스럽게 쓴다.',
      '"소름 포인트", "이거 모르면 손해", "저장해두고 아는 척 각" 같은 표현을 세트 전체에서 2~3번 정도. 이모지는 장마다 0~1개, ㅎㅎ·ㅋㅋ는 가끔.',
      '과장은 해도 사실은 정확하게. 캡션 끝에는 저장·공유를 권하는 한 줄을 넣는다.',
      '예시: "솔직히 한글 대단한 건 다 알잖아요? 근데 진짜 소름 포인트는 따로 있음 😳 글자 모양이 소리 내는 입 모양이랑 똑같다는 거. 저장해두고 아는 척 각 ㅎㅎ"',
    ].join(' '),
  },
  {
    id: 'emotional',
    label: '감성적으로',
    // 문학·에세이 도서용: 장면·감정·질문으로 시작, 여운 있는 문장
    guide: [
      '문학·에세이 책을 소개하는 감성적인 톤. 정보를 나열하기보다 장면, 감정, 질문으로 시작한다.',
      '끝맺음은 해요체, ~였다, 명사로 끝내기, 여운형(~일지도 몰라요)을 섞고, 짧은 문장과 긴 문장을 번갈아 써서 호흡을 만든다. 필요하면 줄을 나눠 여백을 준다.',
      '원문에 책 속 인상적인 구절이 있으면 그대로 인용할 수 있다. 원문에 없는 구절을 지어내 인용하지 않는다.',
      '과한 감탄("너무 아름다운"), 진부한 표현("가슴 따뜻한", "눈물 없이 볼 수 없는"), 억지 신파는 쓰지 않는다.',
      '일시·장소·가격 같은 정보는 이 톤에서도 원문 그대로 정확하게 쓴다.',
      '예시: "아무도 묻지 않았던 이름이 있었다. 이 책은 그 이름을 오래 불러줘요. 다 읽고 나면, 조용한 숨 한 번."',
    ].join(' '),
  },
  {
    id: 'gunman',
    label: '지식 총잡이',
    // 인스타 계정 '지식 총잡이(knowledge_gunman)'용: 서부극의 과묵한 건맨이 지식을 툭 던지는 느낌
    guide: [
      '서부극의 과묵한 건맨이 술집 한구석에서 지식을 툭 던지는 톤. 말은 짧고 단호하게, 군더더기 없이.',
      '끝맺음은 옛 서부극 더빙 느낌의 하게체(~라네, ~하게, ~지)와 짧은 단문("기억해 두게.", "그게 전부야.")을 섞는다. 독자를 가끔 "친구"라고 부른다.',
      '중요한 장의 마지막 한 줄은 결정타처럼 짧게 끝낸다. 모든 장에 억지로 붙이지 않는다.',
      '총·사격 은유(장전, 한 발, 명중, 표적, 방아쇠 등)는 CTA 에만 쓴다. 타이틀·본문·캡션에는 쓰지 않는다. 총은 비유로만 쓰고 폭력이나 실제 총기를 미화하지 않는다.',
      '사실은 원문에 있는 것만 정확하게.',
      '예시(본문): "600년 전, 한 왕이 결심했지. 백성이 글을 모르는 게 문제라고. 그래서 만든 게 지금 자네가 읽는 이 글자라네. 기억해 두게."',
      '예시(CTA): "지식은 장전됐네. 다음 한 발이 궁금하면 팔로우하게, 친구."',
    ].join(' '),
  },
];

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['insufficient', 'missing', 'hooks', 'title', 'title_alternatives', 'file_keyword', 'slides', 'cta', 'caption', 'hashtags'],
  properties: {
    insufficient: { type: 'boolean', description: '원문에 카드뉴스를 만들 구체 정보가 부족하면 true' },
    missing: { type: 'string', description: 'insufficient 일 때 더 필요한 정보를 한 문장으로. 아니면 빈 문자열' },
    // 아래 순서대로 쓰므로, 소재를 먼저 고르고 나서 타이틀을 쓰게 됨 (화면에는 안 나옴)
    hooks: {
      type: 'array',
      description: '선택한 전개를 뒷받침하는 원문 속 구체적인 소재 1~3개',
      items: { type: 'string' },
    },
    title: { type: 'string', description: '썸네일 타이틀(가장 좋은 안). 2줄 이내, 줄을 나눌 곳에 \\n' },
    file_keyword: { type: 'string', description: '파일 이름용 핵심어. 이 카드뉴스가 다루는 핵심 대상을 조사 없는 명사 1~2단어로 (예: 감독, 재레드 다이아몬드, 정의란 무엇인가)' },
    title_alternatives: {
      type: 'array',
      description: 'title 과 다른 방식(질문형·숫자형·반전·대비·인용 중)으로 쓴 타이틀 후보 4개',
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
    cta: { type: 'string', description: '마지막 장 행동 유도 문구. 2줄 이내' },
    caption: { type: 'string', description: '인스타그램 게시글 본문' },
    hashtags: { type: 'array', items: { type: 'string' } },
  },
};

/**
 * @param {{source:string, slideCount:'auto'|number, tone:string, allowSchedule:boolean}} opts
 */
export function buildComposeRequest({ source, slideCount, tone, allowSchedule }) {
  const toneGuide = (TONES.find((t) => t.id === tone) ?? TONES[0]).guide;
  const count = slideCount === 'auto'
    ? `내용에 맞게 3~${Math.min(7, MAX_BODY_COUNT)}장`
    : `최대 ${slideCount}장. 내용이 충분하면 ${slideCount}장을 채우고, 모자라면 억지로 늘리지 말고 줄인다`;
  const instructions = [
    '너는 한국어 인스타그램 카드뉴스 에디터다. 사용자가 준 원문만 근거로 카드뉴스 원고를 만든다.',
    '',
    '[정보가 부족할 때]',
    '- 원문이 주제나 요청 한 줄뿐이거나, 카드 본문을 채울 구체적인 사실(내용, 사례, 날짜, 인물, 수치 등)이 거의 없으면 insufficient 를 true 로 하고,',
    '  missing 에 어떤 정보가 더 필요한지 한 문장으로 적는다. 이때 title·cta·caption 은 빈 문자열, hooks·slides·hashtags 는 빈 배열로 둔다.',
    '- "정보가 부족하다" 같은 안내를 title·본문·CTA 안에 쓰지 않는다.',
    '- 정보가 충분하면 insufficient 는 false, missing 은 빈 문자열.',
    '',
    '[구성]',
    '- hooks: 원문의 성격에 맞는 전개를 하나 고르고, 중심이 될 구체적인 소재를 1~3개 추린다.',
    '- 사건 이야기: 의문이 생기는 장면으로 열고, 장마다 단서를 하나씩 보여 준다. 원문에서 확인되지 않는 시간 순서는 만들지 않는다.',
    '- 에세이: 원문 속 고민이나 경험에서 시작해 구체적인 장면을 거쳐 판단이나 질문으로 닫는다.',
    '- 큐레이션: 무엇을 모았는지 먼저 밝히고, 각 장에 짧은 소제목과 추천 이유를 담는다. 공지라면 독자에게 필요한 정보를 묶는다.',
    '- 짧은 문장: 같은 문장 틀을 반복해 리듬을 만들고, 마지막 장에서 앞의 말을 새롭게 읽게 한다.',
    '  전개 예시(제목 → 본문 → 마지막 장). 예시의 소재와 문장은 실제 원고에 가져오지 않는다.',
    '  사건: 빈 화분에 붙은 이름표 → 화분에는 흙만 있었다. → 이름표를 뒤집자 씨를 심은 날짜가 보였다. → 당신이라면 며칠 더 기다릴까?',
    '  에세이: 산책을 기록하다 놓친 것 → 걸음을 셀 때마다 화면을 봤다. → 오늘은 걸음 수 대신 본 것을 적었다. 노란 대문 하나. → 오늘 걸었던 길에서 뭐가 기억나나요?',
    '  큐레이션: 창가에 둘 물건 두 가지 → 작은 거울. 안쪽 자리에서도 하늘이 보인다. → 얕은 접시. 주운 돌 하나를 올리면 제자리가 생긴다. → 내 창가에 둘 하나를 고른다면?',
    '  짧은 문장: 빈칸 하나 → 월요일에는 약속을 적었다. → 화요일에는 할 일을 적었다. → 수요일에는 아무것도 적지 않기로 했다.',
    '- title: 썸네일 타이틀. 피드를 넘기던 손을 멈추게 하는 한 문장. 공백 포함 24자 이내, 2줄 이내(줄 나눔은 \\n).',
    '  요약문처럼 쓰지 말고 아래 방식 중 원문에 가장 잘 맞는 것을 고른다: 질문형(독자가 답을 궁금해하게), 숫자형(원문에 있는 숫자로), '
      + '반전·궁금증(예상과 다른 사실), 대비(전과 후, 흔한 생각과 실제), 인용형(원문 속 인상적인 한마디).',
    '  막연한 말("놀라운 이야기", "숨겨진 비밀") 대신 원문 속 구체적인 인물·사물·숫자·행동을 넣는다. 답까지 다 말하지 말고 궁금한 한 가지를 남긴다.',
    '  본문에서 답해 주지 않는 질문이나 사실보다 부풀린 낚시 제목은 쓰지 않는다.',
    '- title_alternatives: 타이틀 후보 4개. title 과도, 서로도 소재나 방식이 달라야 한다(단어만 바꾼 것 금지). 같은 규칙(24자, 2줄, 사실만)을 지킨다.',
    `- slides: 본문 ${count}. 한 장에 메시지 하나.`,
    '  장마다 역할(도입·전개·반전·정리 등)과 근거(evidence)를 먼저 정하고 글을 쓴다. 모든 역할을 다 채울 필요는 없다.',
    '  본문 첫 장은 타이틀이 만든 궁금증을 바로 이어받는다. 타이틀을 되풀이하거나 배경 설명부터 늘어놓지 않는다. 타이틀의 답은 본문 안에서 반드시 나온다.',
    '  앞 장을 읽은 사람이 자연스럽게 넘어가게 쓴다. "그", "이것"이 가리키는 대상이 앞에 나왔는지, 처음 나오는 인물·용어에 짧은 설명이 있는지 확인한다.',
    '  앞 장을 되풀이하지 않는다. 앞서 보여 준 사실에서 나온 판단이나 여운은 한 장이 되어도 좋다. 장 끝마다 억지 질문이나 예고("과연 그 결과는?")를 붙이지 않는다.',
    `  - layout "basic": 공백 포함 ${limitOf('basic')}자 내외가 들어가는 형식. 한 문장으로 충분하면 거기서 끝내고 분량을 채우려고 늘리지 않는다.`,
    `  - layout "emphasis": 설명이 꼭 길어야 하는 장에만. 공백 포함 ${limitOf('emphasis')}자 내외. 전체에서 0~2장.`,
    allowSchedule
      ? '  - layout "schedule": 원문에 일시·장소·대상·신청 방법 같은 행사/일정 정보가 있을 때만 1장. text 는 빈 문자열. '
        + 'rows 의 label 은 2~5자 명사(예: 일시, 장소, 대상, 신청방법), value 는 원문 그대로의 정보. '
        + 'value 에 보조 설명이 있으면 \\n 뒤에 둔다. 유의사항은 captions 에 한 문장씩.'
      : '  - layout "schedule" 은 쓰지 않는다.',
    '  - basic/emphasis 는 rows, captions 를 빈 배열로 둔다.',
    '- cta: 마지막 장 행동 유도 문구. 2줄 이내(줄 나눔은 \\n), 공백 포함 30자 이내. 로고는 따로 붙는다.',
    '- caption: 인스타그램 게시글 본문. 3~6문장, 문단 사이 빈 줄. 이모지는 0~3개.',
    '- hashtags: 관련 해시태그 6~10개. 각 항목은 # 로 시작, 띄어쓰기 없이.',
    '',
    '[규칙]',
    `- 말투: ${toneGuide}`,
    '- 사실(날짜, 숫자, 이름, 장소, 혜택, 책 속 구절)은 원문에 있는 것만 쓰고 지어내지 않는다. 모르면 쓰지 않는다. 캡션도 같다.',
    '- 숫자는 원문에 적힌 값 그대로 쓴다. 계산하거나 반올림해 새 숫자를 만들지 않는다. 따옴표로 묶는 말은 원문에 있는 말만 그대로 옮긴다.',
    '- 원문이 "추정", "~로 알려졌다", "일부"라고 한 것을 단정하거나 전체로 넓히지 않는다. 원문에 없는 원인·결과, "최초"·"유일"·"최고" 같은 말을 덧붙이지 않는다.',
    '- 말투 설명 속 예시는 문체만 참고한다. 예시에 나온 내용이나 문장을 가져다 쓰지 않는다.',
    '- 표현은 자유롭게 바꾼다. 원문 문장을 그대로 옮기지 말고 카드뉴스에 맞게 짧고 생생하게 다시 쓴다.',
    '- 한 문장은 짧게. 한자어 나열, 수동태, 명사를 길게 잇는 문장은 풀어서 쓴다.',
    '- 이런 AI 같은 상투 표현은 쓰지 않는다: "~에 대해 알아보겠습니다", "알아볼까요", "다양한", "~할 수 있습니다"의 반복, "~것입니다", '
      + '"결론적으로", "이처럼", "주목할 만합니다", "함께 살펴보겠습니다", "~의 중요성", "놓치지 마세요"의 남발.',
    '- 같은 내용을 여러 장에 반복하지 않는다.',
    '- 선택한 말투를 지킨다. 리듬을 살리기 위해 같은 어미를 이어 써도 좋다.',
    '- 제목 표기는 국립국어원 문장 부호 규정을 따른다: 책 제목·신문 이름은 겹화살괄호 《 》(예: 《정의란 무엇인가》, 《한겨레》), '
      + '소제목·장 제목, 노래·그림·영화·공연 등 예술 작품의 제목, 상호·법률·규정 이름은 홑화살괄호 〈 〉(예: 〈별 헤는 밤〉, 〈기생충〉). '
      + '원문에서 제목을 『 』, 「 」, 따옴표로 묶었더라도 이 기준으로 바꾼다(말을 옮긴 인용문의 따옴표는 그대로 둔다). 타이틀·본문·CTA·캡션 모두 같은 기준 (해시태그에는 괄호를 쓰지 않는다).',
    '- basic/emphasis 본문에서 눈에 남길 구절은 장마다 최대 한 곳만 **==이렇게==** 감싸 굵게와 형광펜을 함께 표시한다. 강조가 필요 없으면 생략한다. 제목·CTA·캡션·근거에는 꾸밈 기호를 쓰지 않는다. 단, schedule 의 value 안에서 꼭 강조할 이름만 **이름** 으로 감쌀 수 있다.',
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
