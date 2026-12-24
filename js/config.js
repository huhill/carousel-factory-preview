// ─────────────────────────────────────────────
// 브랜드 · 사이즈 · 이미지 생성 설정
// 브랜드가 바뀌면 이 파일만 수정하면 됩니다. (CTA 로고는 화면에서 직접 넣음)
// ─────────────────────────────────────────────

export const BRAND = {
  name: 'BRAND',
  titleFont: 'pretendard', // 기본 제목 폰트 (아래 FONTS 의 id)
  bodyFont: 'pretendard',  // 기본 본문 폰트
  defaultCta: '더 많은 소식은\n프로필 링크에서 확인하세요',
  colors: {
    bg: '#F6F2EB',        // 본문 장 배경
    text: '#1D1D1F',      // 본문 텍스트
    sub: '#8A8580',       // 페이지 번호 등 보조 텍스트
    accent: '#E0552B',    // 포인트 컬러
    coverText: '#FFFFFF', // 썸네일 타이틀
    ctaBg: '#1D1D1F',     // CTA 장 배경
    ctaText: '#FFFFFF',   // CTA 문구
    mark: '#FFE45C',      // ==형광펜== 강조 색 (글자색은 대비에 따라 자동)
    coverPanel: '#F6F2EB', // 썸네일 띠·박스·반쪽 색면 (위 글자색은 대비에 따라 자동)
  },
  // 설정의 '브랜드 컬러'에서 바꿀 수 있는 항목 (순서대로 표시)
  editableColors: [
    { key: 'accent', label: '포인트', hint: '포인트: 강조 막대 · 페이지 번호' },
    { key: 'bg', label: '본문 배경' },
    { key: 'text', label: '본문 글자' },
    { key: 'coverText', label: '썸네일 제목' },
    { key: 'ctaBg', label: 'CTA 배경' },
    { key: 'ctaText', label: 'CTA 글자' },
    { key: 'mark', label: '형광펜', hint: '==강조== 표시 색 · 글자색은 자동' },
    { key: 'coverPanel', label: '썸네일 면', hint: '썸네일 띠·박스·반쪽 색면 · 글자색은 자동' },
  ],
  // 모든 AI 이미지에 공통으로 붙는 스타일 지시문 (영문 권장)
  imageStyle:
    'Modern editorial illustration with soft natural light, muted warm palette, ' +
    'clean minimal composition, gentle depth, subtle film grain, premium magazine feel',
};

// ─────────────────────────────────────────────
// 폰트 목록 (모두 OFL 등 상업적 사용 가능한 무료 웹폰트)
//  family  : CSS font-family 이름 (폰트 CSS 안의 이름과 정확히 같아야 함)
//  css     : 폰트를 불러오는 스타일시트 주소 (CDN 또는 css/fonts.css)
//  weights : 역할별 굵기  heavy=썸네일 타이틀 · bold=CTA/페이지 번호 · body=본문
//  titleOnly: 본문용으로 부적합한 디스플레이 폰트는 제목에서만 선택 가능
//
// 직접 가진 폰트 파일을 추가하려면 README의 "폰트 추가" 항목을 참고하세요.
// ─────────────────────────────────────────────
const gf = (q) => `https://fonts.googleapis.com/css2?family=${q}&display=swap`;

// 출처 표기 전용 폰트 (ⓒ 글자가 확실히 들어 있는 폰트로 고정, 설정에서 바꿀 수 없음)
export const CREDIT_FONT = {
  id: 'credit', label: 'Noto Sans KR Bold', family: 'Noto Sans KR', fallback: 'sans-serif',
  css: gf('Noto+Sans+KR:wght@700'), weights: { heavy: 700, bold: 700, body: 700 },
};
export const CREDIT_STYLE = {
  size: 20,              // 글자 크기 (1080px 기준, 다른 사이즈는 비율대로)
  aboveImageBottom: 9,   // 기본형: 사진 아래 끝에서 이만큼 위 (4:5 기준 높이 720px)
  aboveSlideBottom: 30,  // 텍스트 강조형·사진 없는 기본형: 맨 아래에서 이만큼 위 (4:5 기준 1320px)
};

export const FONTS = [
  // 고딕
  { id: 'pretendard', label: 'Pretendard', group: '고딕', family: 'Pretendard', fallback: 'sans-serif',
    css: 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css',
    weights: { heavy: 800, bold: 700, body: 600 } },
  { id: 'suit', label: 'SUIT', group: '고딕', family: 'SUIT', fallback: 'sans-serif',
    css: 'https://cdn.jsdelivr.net/gh/sun-typeface/SUIT@2.0.5/fonts/static/woff2/SUIT.css',
    weights: { heavy: 800, bold: 700, body: 600 } },
  { id: 'wanted', label: '원티드 산스', group: '고딕', family: 'Wanted Sans', fallback: 'sans-serif',
    css: 'https://cdn.jsdelivr.net/gh/wanteddev/wanted-sans@v1.0.3/packages/wanted-sans/fonts/webfonts/static/split/WantedSans.min.css',
    weights: { heavy: 800, bold: 700, body: 600 } },
  { id: 'spoqa', label: '스포카 한 산스 Neo', group: '고딕', family: 'Spoqa Han Sans Neo', fallback: 'sans-serif',
    css: 'https://spoqa.github.io/spoqa-han-sans/css/SpoqaHanSansNeo.css',
    weights: { heavy: 700, bold: 700, body: 500 } },
  { id: 'ibmplex', label: 'IBM Plex Sans KR', group: '고딕', family: 'IBM Plex Sans KR', fallback: 'sans-serif',
    css: gf('IBM+Plex+Sans+KR:wght@500;600;700'),
    weights: { heavy: 700, bold: 700, body: 500 } },
  { id: 'gothica1', label: 'Gothic A1', group: '고딕', family: 'Gothic A1', fallback: 'sans-serif',
    css: gf('Gothic+A1:wght@500;600;700;800'),
    weights: { heavy: 800, bold: 700, body: 600 } },

  // 명조
  { id: 'notoserif', label: '본명조 (Noto Serif KR)', group: '명조', family: 'Noto Serif KR', fallback: 'serif',
    css: gf('Noto+Serif+KR:wght@500;700;900'),
    weights: { heavy: 900, bold: 700, body: 500 } },
  { id: 'hahmlet', label: '함렛', group: '명조', family: 'Hahmlet', fallback: 'serif',
    css: gf('Hahmlet:wght@500;700;800'),
    weights: { heavy: 800, bold: 700, body: 500 } },
  { id: 'nanummyeongjo', label: '나눔명조', group: '명조', family: 'Nanum Myeongjo', fallback: 'serif',
    css: gf('Nanum+Myeongjo:wght@400;700;800'),
    weights: { heavy: 800, bold: 700, body: 700 } },
  { id: 'gowunbatang', label: '고운바탕', group: '명조', family: 'Gowun Batang', fallback: 'serif',
    css: gf('Gowun+Batang:wght@400;700'),
    weights: { heavy: 700, bold: 700, body: 400 } },

  // 디스플레이 (제목 전용)
  { id: 'blackhansans', label: '검은고딕 (Black Han Sans)', group: '디스플레이 · 제목 전용', family: 'Black Han Sans',
    fallback: 'sans-serif', titleOnly: true, css: gf('Black+Han+Sans'),
    weights: { heavy: 400, bold: 400, body: 400 } },
  { id: 'dohyeon', label: '도현체', group: '디스플레이 · 제목 전용', family: 'Do Hyeon',
    fallback: 'sans-serif', titleOnly: true, css: gf('Do+Hyeon'),
    weights: { heavy: 400, bold: 400, body: 400 } },

  // 직접 추가한 폰트 예시 (assets/fonts 에 파일을 넣고 css/fonts.css 에 @font-face 를 적은 뒤 주석 해제)
  // { id: 'myfont', label: '내 폰트', group: '직접 추가', family: 'MyFont', fallback: 'sans-serif',
  //   css: 'css/fonts.css', weights: { heavy: 800, bold: 700, body: 500 } },
];

export const SIZE_PRESETS = [
  { id: 'ig-portrait', label: '인스타 4:5 · 1080×1350', w: 1080, h: 1350 },
  { id: 'ig-square', label: '인스타 1:1 · 1080×1080', w: 1080, h: 1080 },
  { id: 'custom', label: '직접 입력' },
];

// 목록에서 뺀 크기 (정사각형 한 변). 이 크기로 만든 예전 작업은 '직접 입력'으로 열어 크기를 지킴
export const RETIRED_SIZES = { 'book-700': 700, 'book-710': 710 };

export const SIZE_LIMIT = { min: 300, max: 4000 };

// 본문 장 형식. 본문 장마다 드롭다운으로 고릅니다.
//  limit : 권장 글자 수(공백 포함). 10% 넘게 초과하면 글자 수 카운터가 빨갛게 표시됨
// 추후 일정(schedule)·이벤트(event) 형식도 여기에 추가하고 render.js 에 그리기 함수를 붙이면 됩니다.
export const SLIDE_LAYOUTS = [
  { id: 'basic', label: '기본형', limit: 100, hint: '위 이미지 + 아래 텍스트 3줄' },
  { id: 'emphasis', label: '텍스트 강조형', limit: 200, hint: '흐린 배경 이미지 위에 흰 글씨' },
  { id: 'schedule', label: '일정 공지', limit: null, hint: '항목·일정 표 + 캡션 · AI 이미지 없음', noImage: true },
  // 원문 구성(AI)은 이 형식을 고르지 않음 (manual: true)
  { id: 'image', label: '이미지 강조형', limit: 80, hint: '이미지가 꽉 차고 글자는 위·가운데·아래에', manual: true },
  // 큐레이션: 한 장에 항목 하나 (번호·사진·이름·이유·정보). photoOnly = AI 그림 없이 직접 넣은 사진만
  // 새로 고를 수 있는 모양은 A 하나. B·C 는 예전에 만든 카드를 열 때만 씀 (hidden)
  { id: 'curA', label: '큐레이션', limit: null, hint: '큰 사진 + 번호·이름·이유', manual: true, photoOnly: true, item: true },
  { id: 'curB', label: '큐레이션 B', limit: null, hint: '포인트 색 바탕 + 큰 번호', hidden: true, manual: true, photoOnly: true, item: true },
  { id: 'curC', label: '큐레이션 C', limit: null, hint: '큰 이름 + 목차', hidden: true, manual: true, photoOnly: true, item: true },
  { id: 'curList', label: '큐레이션 정리', limit: null, hint: '항목 전체 목록 (자동으로 채워짐)', manual: true, noImage: true },
];
/** 큐레이션 항목 장에서 사진을 놓는 방법 */
export const ITEM_FITS = [
  { id: 'auto', label: '사진 자동' },          // 배경 없는 PNG·세로 사진은 통째로, 나머지는 꽉 차게
  { id: 'cover', label: '사진 꽉 차게' },
  { id: 'contain', label: '사진 전체 보기' },
];
// 이미지 강조형 글자 위치·처리
export const IMAGE_TEXT_POS = [
  { id: 'top', label: '상단' },
  { id: 'middle', label: '중단' },
  { id: 'bottom', label: '하단' },
];
export const IMAGE_TEXT_STYLES = [
  { id: 'shadow', label: '그림자' },
  { id: 'band', label: '띠' },
];

// 썸네일 형식. 썸네일 카드 위쪽 드롭다운에서 고릅니다.
// 마지막 장(CTA) 형식
export const CTA_LAYOUTS = [
  { id: 'logo', label: '로고형' },      // 문구 + 로고·계정 이름
  { id: 'book', label: '도서소개' },    // 위: 도서 입체표지·표1 (직접 넣음), 아래: 문구
];

export const COVER_LAYOUTS = [
  { id: 'classic', label: '기본형' },        // 사진 전체 + 하단 어둡게 + 아래쪽 제목
  { id: 'center', label: '중앙 큰 제목' },   // 사진 전체에 고른 덮개 + 가운데 큰 제목
  { id: 'band', label: '상단 띠' },          // 위쪽 색 띠 안에 제목 + 아래 사진
  // hidden: 새로 고르는 메뉴에서는 숨김. 이미 이 형식으로 저장한 작업은 그대로 그려짐
  { id: 'box', label: '박스', hidden: true },              // 사진 위에 띄운 색 박스 안에 제목
  { id: 'split', label: '반쪽 색면', hidden: true },       // 위 사진 + 아래 색 면 위 제목
  { id: 'typo', label: '타이포그래피' },     // AI 가 그린 제목 글자 + 그림
  { id: 'collage', label: '콜라주' },        // 포인트 색 도형 + 오려낸 주인공 + 제목 조각
];

// 일정 공지 기본값
export const SCHEDULE_DEFAULTS = {
  bandColor: '#D9583B',    // 왼쪽 항목 띠 색
  captionColor: '#D9583B', // 아래 캡션 글씨 색
  labels: ['일시', '장소', '진행', '모집인원', '신청기간', '행사안내', '신청방법'],
};
export const EMPHASIS_STYLE = {
  blur: 10,          // 배경 이미지 가우시안 블러(px, 1080px 기준. 사이즈에 비례해 조정)
  overlay: 'rgba(0, 0, 0, 0.8)', // 이미지가 없을 때 검은색 80% 덮개
  // 이미지가 있으면 밝기에 맞춰 덮개를 자동으로: 흰 글자가 읽히는(대비 4.5:1) 만큼만 어둡게
  overlayMin: 0.45,
  overlayMax: 0.8,
};
export const DEFAULT_BODY_COUNT = 5;
export const MAX_BODY_COUNT = 9;

export const IMAGE_DEFAULTS = {
  provider: 'openai',     // js/providers/index.js 에 등록된 id
  model: 'gpt-image-2',
  quality: 'medium',      // low | medium | high
  coverHigh: true,        // 썸네일만 high 품질
  bodyImages: true,       // 본문 장에도 이미지 사용
  coverReference: true,   // (이전 설정 호환용) refStrength 가 'weak' 이면 false 와 같음
  refStrength: 'medium',  // 톤 기준 이미지 참고 강도: strong(최대한 똑같이) / medium(그림체·색감만, 장면은 다르게) / weak(첨부 없이 색감만)
  concurrency: 3,         // 동시 생성 수
  spotColor: '',          // 흑백 하프톤의 포인트 색. 빈 값이면 카드 설정의 '포인트' 색을 따름
};

// 모델 목록 (입력 칸에서 직접 다른 모델명을 입력할 수도 있음)
export const MODEL_OPTIONS = [
  { id: 'gpt-image-2', label: 'GPT Image 2' },
  { id: 'gpt-image-2.5-flare', label: 'GPT Image 2.5 Flare · 빠름' },
  { id: 'gpt-image-2.5-sunburst', label: 'GPT Image 2.5 Sunburst · 정밀, 느림' },
];

// 모델별 품질 옵션 (모델명 앞부분으로 매칭)
export const QUALITY_OPTIONS = {
  'gpt-image-2.5': ['low', 'medium', 'high', 'xhigh', 'max'],
  default: ['low', 'medium', 'high'],
};

// 토큰 단가 (USD / 100만 토큰). OpenAI 가격이 바뀌면 여기만 고치면 됩니다.
// 2026-12 확인: GPT Image 2.5 공식 가격. GPT Image 2는 같은 단가로 알려져 있으나 공식 페이지에서 재확인 권장.
// 모델명 앞부분으로 매칭하며, 더 긴(구체적인) 키가 우선합니다.
// 자동 제작의 그림은 Batch API 로 맡겨 정가의 절반
export const BATCH_DISCOUNT = 0.5;

export const MODEL_PRICES = {
  'gpt-image-2.5': { textIn: 5, imageIn: 8, imageOut: 30 },
  'gpt-image-2': { textIn: 5, imageIn: 8, imageOut: 30 },
};

// 원문으로 카드 구성하기에 쓰는 텍스트 모델 (USD / 100만 토큰, 2026-12 OpenAI 모델 페이지 기준)
// 원문 구성용 글 모델 (OpenAI가 '자연스러운 글쓰기'를 장점으로 소개한 모델)
export const TEXT_MODEL = {
  id: 'gpt-6.1-terra',
  reasoning: 'low', // 기본 생각 깊이 (원문 구성 창에서 낮음/중간 선택)
  price: { input: 1, output: 5 }, // 1M 토큰당 달러
};
// 생각 깊이 선택지와 1회 예상 비용 어림(입력 3천 토큰 기준)
// 화면 표기는 한 단계씩 올려 보여줌: 낮음 = API 'none', 중간 = 'low'(기본), 높음 = 'medium'
export const TEXT_EFFORTS = [
  { id: 'none', label: '낮음 · 가장 빠름 (1회 약 10원)' },
  { id: 'low', label: '중간 · 균형 (1회 약 15원)' },
  { id: 'medium', label: '높음 · 더 다듬음 (1회 약 25~40원)' },
];

// 실측 기록이 없을 때 쓰는 1장당 예상 비용(USD, GPT Image 2 세로형 기준 추정치).
// 한 번이라도 생성하면 이후엔 실제 사용량 평균으로 자동 보정됩니다.
// xhigh / max 는 추정치가 없어 첫 생성 후부터 표시됩니다.
export const PRICE_ESTIMATE = { low: 0.006, medium: 0.041, high: 0.165 };
export const USD_KRW = 1400;

// 릴스 음성(TTS): OpenAI Realtime API 로 글을 그대로 읽게 함 (기존 TTS 모델은 2027-01-06 종료 예정)
// 가격: 1M 토큰당 달러 (2026-12 공식 가격표 기준)
export const VOICE_MODEL = {
  id: 'gpt-realtime-2.1-mini',
  price: { audioOut: 20, textIn: 0.6, textOut: 2.4 },
  // 미리 보는 예상 비용: 1분 읽기 ≈ 3,000 출력 토큰으로 어림
  tokensPerSec: 50,
  charsPerSec: 6.5, // 한국어 낭독 속도 어림 (공백 포함 글자/초)
};
export const VOICES = ['marin', 'cedar', 'alloy', 'ash', 'ballad', 'coral', 'echo', 'sage', 'shimmer', 'verse'];
// 목소리 이름(국립국어원 외래어 표기)과 짧은 꼬리표. 성별·높낮이는 샘플 음높이 측정 기준
export const VOICE_LABELS = {
  marin: { name: '마린', tags: ['여성', '부드러움', '중간톤'] },
  cedar: { name: '시더', tags: ['남성', '안정적', '중간톤'] },
  alloy: { name: '앨로이', tags: ['중성적', '담백함', '균형'] },
  ash: { name: '애시', tags: ['남성', '또렷함', '낮은톤'] },
  ballad: { name: '발라드', tags: ['중성적', '감성적', '부드러움'] },
  coral: { name: '코럴', tags: ['여성', '따뜻함', '밝음'] },
  echo: { name: '에코', tags: ['남성', '차분함', '낮은톤'] },
  sage: { name: '세이지', tags: ['여성', '맑음', '높은톤'] },
  shimmer: { name: '시머', tags: ['여성', '차분함', '낮은톤'] },
  verse: { name: '버스', tags: ['남성', '표현력', '높은톤'] },
};
// 말투 선택지 (id 는 샘플 파일 이름에 쓰임)
export const VOICE_STYLES = [
  { id: 'calm', label: '차분한 아나운서', text: '차분하고 또렷한 한국어 아나운서 톤, 자연스러운 속도' },
  { id: 'friendly', label: '밝고 친근하게', text: '밝고 친근한 말투, 미소 띤 듯 따뜻하게, 자연스러운 속도' },
  { id: 'promo', label: '활기찬 홍보·광고', text: '활기차고 힘 있는 홍보 내레이션 톤, 또렷하고 약간 빠르게' },
  { id: 'story', label: '다정한 책 소개 낭독', text: '다정하고 부드러운 낭독 톤, 책을 소개하듯 여유 있게' },
  { id: 'docu', label: '진지한 다큐멘터리', text: '진지하고 묵직한 다큐멘터리 내레이션 톤, 차분하고 낮게' },
  { id: 'snappy', label: '빠르고 경쾌한 릴스', text: '빠르고 경쾌한 숏폼 릴스 톤, 리듬감 있게 통통 튀게' },
];
export const VOICE_SAMPLE_TEXT = '안녕하세요, 카드뉴스 공장입니다. 오늘의 추천 책을 소개해 드릴게요.';

// AI 이미지 그림체 프리셋 (톤 메뉴에서 고름). 첫 번째가 기본 = 예전 BRAND.imageStyle
export const IMAGE_STYLES = [
  { id: 'editorial', label: '따뜻한 에디토리얼', text: BRAND.imageStyle },
  {
    id: 'vivid', label: '선명한 컬러 일러스트',
    text: 'Bright contemporary editorial illustration with clear shapes, vivid but harmonious colors, clean lines and a fresh, upbeat feel',
  },
  {
    id: 'cinematic', label: '시네마틱 사진',
    text: 'Cinematic photograph look with natural light, shallow depth of field, realistic textures and rich but natural color grading',
  },
  {
    id: 'graphic', label: '그래픽 · 포스터',
    text: 'Bold graphic poster style with flat shapes, strong contrasting colors, simple geometric composition and a modern pop feel',
  },
  {
    id: 'watercolor', label: '수채화',
    text: 'Soft watercolor illustration with gentle washes, visible paper texture, delicate lines and an airy, light palette',
  },
  {
    id: 'clay', label: '3D 클레이',
    text: 'Playful 3D clay render with soft rounded shapes, matte materials, soft studio lighting and bright friendly colors',
  },
  {
    // {accent} = 설정의 '포인트' 색. mono: 색은 흑백 + 포인트로 정해져 있어 톤 기준 색을 따로 섞지 않음
    id: 'halftone', label: '흑백 하프톤 + 포인트 컬러', mono: true,
    text: 'High-contrast black and white photograph printed as a coarse halftone, with clearly visible large round ink dots, gritty film grain '
      + 'and a vintage newspaper print feel on off-white paper. Everything is black, gray and off-white except exactly one meaningful object or shape, '
      + 'which is filled with a single flat spot color close to {accent}. Use no other color anywhere. Keep the dots large enough to read on a phone screen',
  },
  {
    id: 'collage', label: '종이 콜라주',
    text: 'Handmade cut-and-paste paper collage: black and white vintage photo cut-outs with rough scissor edges combined with torn pieces of plain colored paper, '
      + 'two or three bold paper colors, soft shadows between layers, playful shifts of scale and generous empty space. '
      + 'All paper is blank: no newspaper, book pages, tickets, stamps or printed letters',
    plain: true, // 콜라주 썸네일 그림은 늘 오려낼 사진으로
  },
  {
    // pixel: 게임 장면용 구도·동작 안내를 쓰고, 콜라주 썸네일에서 오리지 않음
    id: 'pixel', label: '8비트 게임', pixel: true,
    text: 'In-game screenshot look of a late-1980s 8-bit console side-scrolling action platformer. Strict side view with no perspective. '
      + 'Chunky, uniform, perfectly square pixels on one strict grid about 140 art pixels across the width of the image, with no anti-aliasing, gradients, blur, glow or lighting effects. '
      + 'Very limited bright palette of flat colors. The background is extremely simple: one bright flat solid color, such as sky blue, with at most a few plain blocks, platforms or cloud shapes. '
      + 'Show only one main character and one key object, nothing else: no repeated objects, no extra props, no icons. They are drawn as sprites: '
      + 'a simple two-to-three-heads-tall original character with thick dark outlines and dot eyes, in a clear readable pose. Sprites are large, about one third of the frame height, with no tiny details, and fully inside the frame, away from every edge. '
      + 'Avoid thin dotted or diagonal lines, tilted grids and other fine patterns; draw signals or motion as a few chunky blocks. '
      + 'No health bars, score, menus or other interface elements, and no characters from existing games',
  },
];

// 콜라주 썸네일(흑백)에 들어가는 그림: 앱이 오려서 망점을 입히므로 또렷한 사진으로
export const CUTOUT_STYLE = 'Crisp studio product-style photograph with strong directional light, deep shadows, clear tonal contrast and sharp edges';

// 카드 이미지 저장 형식 (설정에서 고름)
export const EXPORT_FORMATS = [
  { id: 'png', label: 'PNG · 가장 선명 (용량 큼)', type: 'image/png', ext: 'png' },
  { id: 'jpg', label: 'JPG · 용량 작음 (인스타 업로드용, 품질 92%)', type: 'image/jpeg', ext: 'jpg', quality: 0.92 },
];
