// 원문 대조: AI가 만든 글의 숫자·인용·근거 문장이 원문에 실제로 있는지 브라우저 안에서 확인 (비용 없음)
//  - 원문 자체가 틀렸거나 뜻을 비튼 문장은 잡지 못함. "확인 필요" 표시용이고 글을 고치지는 않음

/** 이보다 짧은 본문 장은 비어 보일 수 있어 알려줌 (공백 포함) */
export const SHORT_TEXT = 20;

const BIG = { 조: 1e12, 억: 1e8, 만: 1e4 };
const SMALL = { 천: 1000, 백: 100 };
const KOREAN = {
  1: '한|하나|일', 2: '두|둘|이', 3: '세|셋|삼', 4: '네|넷|사', 5: '다섯|오', 6: '여섯|육', 7: '일곱|칠', 8: '여덟|팔', 9: '아홉|구', 10: '열|십',
};
const COUNTERS = '가지|개|명|사람|번|권|장|단계|시간|시|달|살|해|차례|배|편|곳|주|마리|줄|년|일|위';

/** 쉼표(1,500)와 점으로 쓴 날짜(2026.12.20)를 읽기 쉬운 꼴로 */
const tidy = (text) => (text ?? '')
  .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
  .replace(/(\d{4})\.\s?(\d{1,2})\.\s?(\d{1,2})(?!\d)/g, '$1년 $2월 $3일');

const PART = String.raw`\d+(?:\.\d+)?[천백]?`;
const NUMBER = new RegExp(String.raw`(?:${PART}[조억만]\s?)*${PART}(?:[조억만])?`, 'g');

/** "1만 5천" → 15000 */
function valueOf(raw) {
  let sum = 0;
  for (const m of raw.matchAll(/(\d+(?:\.\d+)?)([천백]?)([조억만]?)/g)) {
    sum += Number(m[1]) * (SMALL[m[2]] ?? 1) * (BIG[m[3]] ?? 1);
  }
  return Math.round(sum * 1000) / 1000;
}

/** 글 속 숫자 목록 [{ raw, value, after }] */
function numbersIn(text) {
  const t = tidy(text);
  return [...t.matchAll(NUMBER)].map((m) => ({
    raw: m[0].trim(), value: valueOf(m[0]), after: t.slice(m.index + m[0].length),
  }));
}

function sourceNumbers(source) {
  const t = tidy(source);
  const set = new Set(numbersIn(source).map((n) => n.value));
  for (const m of t.matchAll(/\d+/g)) set.add(Number(m[0]));
  // 19:00 · 19시 ↔ 오후 7시
  for (const m of t.matchAll(/(\d{1,2})(?::\d{2}|시)/g)) if (m[1] > 12 && m[1] < 24) set.add(m[1] - 12);
  for (const m of t.matchAll(/(?:오후|저녁|밤)\s?(\d{1,2})/g)) if (m[1] < 12) set.add(Number(m[1]) + 12);
  // 세 가지 ↔ 3가지
  for (const [n, words] of Object.entries(KOREAN)) {
    if (new RegExp(`(?:^|[^가-힣])(?:${words})\\s?(?:${COUNTERS})`).test(t)) set.add(Number(n));
  }
  return set;
}

/** 띄어쓰기·문장 부호를 빼고 비교 */
const squash = (text) => (text ?? '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const quotesIn = (text) => [...(text ?? '').matchAll(/["“]([^"“”]+)["”]/g)].map((m) => m[1].replace(/\s+/g, ' ').trim());

/** 원문과 대조하는 검사기 */
export function makeChecker(source) {
  const numbers = sourceNumbers(source);
  const flat = squash(source);
  return (text, evidence = null) => {
    const issues = [];
    const add = (type, value) => {
      if (!issues.some((i) => i.type === type && i.value === value)) issues.push({ type, value });
    };
    for (const n of numbersIn(text)) {
      if (!n.value || numbers.has(n.value)) continue;
      // "3가지", "2단계"처럼 글을 정리하며 센 숫자는 사실이 아니라 구성
      if (n.value <= 10 && /^\s?(?:가지|단계|줄)/.test(n.after)) continue;
      add('number', n.raw);
    }
    for (const q of quotesIn(text)) if (squash(q).length >= 10 && !flat.includes(squash(q))) add('quote', q);
    if (evidence) {
      const pieces = evidence.flatMap((e) => e.split(/…|\.{3}/)).map(squash).filter(Boolean);
      if (!pieces.length || pieces.some((p) => !flat.includes(p))) add('evidence', '');
    }
    return issues;
  };
}

/** 글을 고쳐서 문제의 숫자·인용이 사라졌으면 그 항목은 빼고 돌려줌 */
export function liveIssues(issues, text) {
  if (!issues?.length) return [];
  const raws = new Set(numbersIn(text).map((n) => n.raw));
  const quotes = new Set(quotesIn(text));
  return issues.filter((i) => (i.type === 'number' ? raws.has(i.value) : i.type === 'quote' ? quotes.has(i.value)
    : i.type === 'short' ? [...(text ?? '').trim()].length < SHORT_TEXT : Boolean((text ?? '').trim())));
}

export function issueText(issues) {
  const numbers = issues.filter((i) => i.type === 'number').map((i) => i.value);
  return [
    numbers.length && `숫자 ${numbers.join(', ')} 원문에 없음`,
    issues.some((i) => i.type === 'quote') && '따옴표 속 문장이 원문과 다름',
    issues.some((i) => i.type === 'evidence') && '근거 문장을 원문에서 못 찾음',
    issues.some((i) => i.type === 'short') && '글이 너무 짧음',
  ].filter(Boolean).join(' · ');
}

/** 저장된 값 읽기 */
export const readIssues = (v) => (Array.isArray(v)
  ? v.filter((i) => i && typeof i.type === 'string').map((i) => ({ type: i.type, value: String(i.value ?? '') })) : []);
