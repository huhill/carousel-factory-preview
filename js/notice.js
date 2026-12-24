// 원문이 행사·모집·공지 글인지 판별 (AI 없이 앱에서 바로. 비용 없음)
// 이야기 글에도 날짜와 장소는 나오므로, 날짜·시간과 함께 '안내문에만 나오는 말'이 둘 이상 있어야 공지로 봄

const WHEN = /\d{1,2}\s*월\s*\d{1,2}\s*일|\d{2,4}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2}|\d{1,2}\s*[./]\s*\d{1,2}\s*\.?\s*\([월화수목금토일]\)|(오전|오후|저녁|아침|낮|밤)\s*\d{1,2}\s*(시|:)|\d{1,2}:\d{2}|매[주달월]\s*(첫째|둘째|셋째|넷째|마지막)?\s*[월화수목금토일]요일/;

// '일시: …', '▶ 장소 …'처럼 줄 앞에 오는 항목 이름
const LABEL = /^[^\p{L}\p{N}\n]*(일\s*시|일\s*정|날\s*짜|기\s*간|시\s*간|장\s*소|위\s*치|대\s*상|정\s*원|인\s*원|모집\s*(?:인원|대상|기간)|참가비|참가\s*비용|수강료|비\s*용|가\s*격|입장료|신\s*청|신청\s*(?:방법|기간|링크)|접\s*수|접수\s*(?:방법|기간|처)|예\s*약|문\s*의|문의처|준비물|강\s*사|출연|혜\s*택|유의\s*사항)\s*(?:[:：|\-–]|\t| {2,})/gmu;

// 풀어 쓴 안내문. 지난 일을 전하는 글("모집했다", "열렸다")은 걸리지 않게 안내하는 말끝만 봄
const SIGNS = [
  /(신청|접수|예약|등록|지원)(은|는|을|를)?\s*[^.\n]{0,24}(하세요|해\s*주세요|바랍니다|받습니다|받아요|받고\s*있|가능합니다|가능해요|하시면|할\s*수\s*있(습니다|어요)|부탁)/,
  /(모집(합니다|해요|하고\s*있|\s*안내|\s*공고|\s*중)|참가자를?\s*(모집|찾습니다|찾아요)|모십니다|초대합니다|초대해요)/,
  /선착순|정원\s*\d+|\d+\s*명\s*(모집|한정|선착순|내외)/,
  /참가비|수강료|입장료|무료\s*(입장|참가|참여|관람)|(참가|참여|관람)\s*무료/,
  /문의(는|\s*[:：]|\s*전화|처)|전화\s*문의/,
  /(열립니다|열려요|엽니다|진행합니다|진행됩니다|진행해요|개최합니다|개최됩니다|운영합니다|운영됩니다|만납니다|만나요|시작합니다|오픈합니다|휴무입니다|휴관합니다|쉽니다)/,
];

/** 행사·모집·공지 글로 보이면 true */
export function looksLikeNotice(source) {
  const text = String(source ?? '');
  if (!WHEN.test(text)) return false;
  const labels = new Set([...text.matchAll(LABEL)].map((m) => m[1].replace(/\s/g, '')));
  const signs = SIGNS.filter((r) => r.test(text)).length;
  // 표처럼 정리한 글은 항목 둘, 풀어 쓴 글은 안내 표현 둘
  return labels.size >= 2 || (labels.size === 1 && signs >= 1) || signs >= 2;
}

// ── 책·장소·물건을 골라 소개하는 목록 글 ──
// 글머리에 '고른 목록'이라는 말이 있고, 번호·제목으로 나눈 항목이 셋 이상일 때만
const PICKS = /추천|큐레이션|모음|모아\s*(봤|보았|뒀|두었)|골라\s*(봤|보았|뒀)|베스트|\bBEST\b|\bTOP\s*\d|(\d+|[두세네]|다섯|여섯|일곱|여덟)\s*(선|권|곳|편|종)(?![가-힣])|[가-힣](기|때)\s*좋은|(볼|갈|읽을|먹을|들을|살|가\s*볼|해\s*볼)\s*만한/i;
// 앞에 붙은 마크다운 제목(##)·굵게(**)는 건너뛰고, '---' 구분선은 항목으로 세지 않음
const HEAD = /^[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*)?(?:(\d{1,2})\s*[.)위번:]|([①-⑳])|[-•·▶▪◆■*✔](?![-*])|\[[^\]\n]{1,30}\]\s*$)\s*(.*)$/gmu;
const TITLED = /『([^』\n]+)』|《([^》\n]+)》|〈([^〉\n]+)〉/g;

const CHOSEN = /골라\s*(봤|보았|뒀|두었)|모아\s*(봤|보았|뒀|두었)|(\d+|[두세네]|다섯|여섯|일곱|여덟|아홉|열)\s*(권|편|곳|가지)[을를]?\s*(추천|소개|골|꼽|권)/;

/** 골라 소개하는 목록 글로 보이면 true */
export function looksLikeCuration(source) {
  const text = String(source ?? '').trim();
  if (!PICKS.test(text.slice(0, 160)) && !CHOSEN.test(text.slice(0, 300))) return false;
  // '일시: …' 같은 안내 항목은 소개하는 대상이 아님
  const heads = [...text.matchAll(HEAD)].filter((m) => !new RegExp(LABEL.source, 'mu').test(m[3] || m[0]) && !/^\s*(#|$)/.test(m[3] ?? '-'));
  if (heads.length >= 3) return true;
  const lines = text.split('\n').filter((l) => /^\s*(?:#{1,6}\s+)?(?:\*\*)?(『[^』]+』|《[^》]+》|〈[^〉]+〉)/.test(l));
  if (new Set(lines.map((l) => l.match(TITLED)?.[0])).size >= 3) return true;
  // 말하듯 풀어 쓴 추천 글: 제목이 문장 속에 있어도, 고른 개수나 '골라봤다'는 말이 앞에 있고 서로 다른 제목이 셋 이상
  return CHOSEN.test(text.slice(0, 300)) && new Set(text.match(TITLED)).size >= 3;
}

/** '자동'이면 원문을 보고 정함. 요즘 이야기를 골랐으면 이야기로 */
export const resolveKind = (kind, source, modern = null) => {
  if (kind !== 'auto') return kind;
  if (modern) return 'story';
  if (looksLikeCuration(source)) return 'curation';
  return looksLikeNotice(source) ? 'notice' : 'story';
};
