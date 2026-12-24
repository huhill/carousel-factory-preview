// 타이포그래피 썸네일의 제목 글자: AI 가 손으로 그린 듯한 글자를 단색 배경에 그리고, 앱이 배경을 지워 씁니다.
//  ① planLettering : 글 모델이 스타일·줄 나눔·글자에 넣을 장난을 정함 (몇 원)
//  ② letteringPrompt → 이미지 모델 (중간 품질 1장)
//  ③ cutLettering : 단색 배경 지우고 글자만 남김 (무료)
//  ④ readLettering : 글 모델이 그려진 글자를 다시 읽어 제목과 비교 (몇 원)

import { normalizeSplit } from './letter-split.js?v=20261224163159';
import { TEXT_MODEL } from './config.js?v=20261224163159';
import { addSpend } from './pricing.js?v=20261224163159';
import { requestStructured } from './providers/openai-text.js?v=20261224163159';

/** 글자 그림은 늘 중간 품질: 높은 품질과 차이가 작고 값은 1/4 */
export const LETTER_QUALITY = 'medium';
/** 아이디어 + 글자 검사에 드는 글 모델 값 어림 (USD) */
export const LETTER_TEXT_USD = 0.005;

export const TYPO_STYLES = [
  {
    id: 'puffy', label: '통통', color: '#FFFFFF', shape: 'landscape',
    when: 'warm, cute, funny or food/lifestyle topics',
    look: 'puffy, very fat rounded letters in {color} like soft marshmallow dough, with a thin {line} slightly wobbly outline; flat colour, no shading',
  },
  {
    // 새로 고를 수는 없음. 이미 이 스타일로 그린 카드가 그대로 보이게 남겨 둠
    id: 'pen', label: '손글씨', retired: true, color: '#B01010', shape: 'landscape',
    when: 'dry humour, office life, empathy, honest or personal topics',
    look: 'tall, narrow, naive pen handwriting drawn with one even medium-thick marker line, strokes slightly shaky with blunt rounded ends, letters stretched very tall like a '
      + 'dry-humour cartoonist\'s caption. The key words are {color}, every other letter is pure black. One thin hand-drawn, slightly arched black line runs under each text line',
  },
  {
    id: 'fill', label: '꽉 채움', color: '#5B8FE8', shape: 'square',
    when: 'history, objects, art, science, or one iconic thing',
    look: 'huge flat {color} letters of even monoline stroke with square-cut ends, quirky modernist Korean poster lettering, big round ㅇ, strokes leaning a few degrees at random, '
      + 'every line stretched to the full width. Every consonant and vowel keeps its plain standard structure, no loops or curls. One flat colour only, no outline, no shadow',
  },
  {
    id: 'angular', label: '각진', color: '#FFFFFF', shape: 'landscape',
    when: 'provocative, witty, psychological, trend or controversial topics',
    look: 'chunky angular {color} letters that look cut from paper with scissors, slanted cuts, small square holes, thin black outline. The key words have a hard black 3D drop shadow; '
      + 'the other words stay plain',
  },
];
/** 지금 고를 수 있는 스타일 */
export const LIVE_STYLES = TYPO_STYLES.filter((t) => !t.retired);
export const typoStyle = (id) => TYPO_STYLES.find((t) => t.id === id) ?? TYPO_STYLES[0];
const HEX = /^#[0-9a-f]{6}$/i;

/** 저장된 값 → 올바른 설정. style 이 auto 면 AI 가 고른 picked 를 씀 */
export function normalizeTypo(t) {
  const num = (v, d, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  // 뺀 스타일은 이미 그린 글자(title 이 있음)에서만 유지
  const known = (id) => TYPO_STYLES.some((x) => x.id === id && (!x.retired || t.title));
  return {
    style: known(t?.style) ? t.style : 'auto',
    picked: known(t?.picked) ? t.picked : '',
    color: HEX.test(t?.color ?? '') ? t.color : '',
    idea: typeof t?.idea === 'string' ? t.idea.slice(0, 400) : '',
    ideaBy: t?.ideaBy === 'user' ? 'user' : 'ai',
    ideaFor: typeof t?.ideaFor === 'string' ? t.ideaFor : '', // 이 아이디어를 낸 제목
    keyWords: typeof t?.keyWords === 'string' ? t.keyWords : '',
    lines: Array.isArray(t?.lines) ? t.lines.filter((l) => typeof l === 'string') : [],
    dx: num(t?.dx, 0, -1, 1), // 자동 자리에서 옮긴 만큼 (카드 폭·높이 비율)
    dy: num(t?.dy, 0, -1, 1),
    size: num(t?.size, 1, 0.4, 1.8),
    dark: t?.dark === true,              // 배경 어둡게 (글자 뒤에 검은 막)
    shade: num(t?.shade, 0.5, 0, 1),     // 검은 막 진하기
    paint: Array.isArray(t?.paint) ? t.paint.filter((x) => Array.isArray(x) && Number.isInteger(x[0]) && x[0] >= 0 && HEX.test(x[1] ?? '')) : [], // 칠한 조각: [조각 픽셀 번호, 색]
    split: normalizeSplit(t?.split), // 글자별 나눔과 옮긴 자리 (안 나눴으면 null)
    title: typeof t?.title === 'string' ? t.title : '', // 글자 그림에 쓴 제목
    made: typeof t?.made === 'string' ? t.made : '',    // 글자 그림을 그릴 때의 스타일|색
    read: typeof t?.read === 'string' ? t.read : '',    // 글자 검사에서 읽힌 글
  };
}
/** 뺀 스타일이면 'AI가 고름'으로 되돌림 (새로 그릴 때) */
export const dropRetired = (typo) => (pickedStyle(typo).retired ? { ...typo, style: 'auto', picked: '' } : typo);
export const pickedStyle = (typo) => typoStyle(typo.style === 'auto' ? typo.picked : typo.style);
export const typoColor = (typo) => typo.color || pickedStyle(typo).color;

/** 배경에 까는 검은 막의 진하기 (꺼져 있으면 0) */
export const typoShade = (typo) => (typo.dark ? typo.shade : 0);

/** 띄어쓰기·문장부호를 뺀 글 (같은 제목인지 비교용) */
export const bare = (text) => String(text ?? '').replace(/[^\p{L}\p{N}]/gu, '');

// ── ① 스타일 · 줄 나눔 · 장난 ───────────────────

const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['style', 'lines', 'key_words', 'idea'],
  properties: {
    style: { type: 'string', enum: LIVE_STYLES.map((t) => t.id) },
    lines: { type: 'array', items: { type: 'string' }, description: '제목을 줄로 나눈 것. 이어 붙이면 제목과 똑같아야 함' },
    key_words: { type: 'string', description: '가장 눈에 띄게 할 낱말 1~2개. 제목에 있는 글자 그대로, 쉼표로 구분' },
    idea: { type: 'string', description: '글자에 넣을 장난. 한국어 1~3문장' },
  },
};
const PLAN_RULES = [
  '너는 한국 매거진 인스타그램 썸네일의 제목 글자를 직접 그리는 레터링 디자이너다. 제목을 읽고 글자를 어떻게 그릴지 정한다.',
  `스타일: ${LIVE_STYLES.map((t) => `${t.id} = ${t.when}`).join(' / ')}.`,
  'lines: 제목의 글자와 순서를 하나도 바꾸지 말고 뜻이 끊기지 않게 줄만 나눈다. fill 은 3~4줄, 한 줄 길이가 비슷하게. 나머지는 띄어쓰기를 뺀 글자가 12자 이하면 2줄, 넘으면 3줄. 조사만 다음 줄로 떨어뜨리지 않는다. 제목에 줄바꿈이 있으면 되도록 따른다.',
  'idea: 낱말의 뜻을 글자 모양으로 보여주는 장난을 한두 개만. 어느 낱말의 어느 부분을 어떻게 바꾸는지 구체적으로 쓴다.',
  '좋은 예: "달걀의 획 위에 작은 노른자를 하나씩 얹는다", "보세요의 ㅇ을 옆을 보는 눈알 한 쌍으로 그린다", "잡생각을 뭉게구름 모양 획으로 그린다".',
  '읽기가 먼저다. 자음·모음의 뼈대는 그대로 두고 ㅇ 구멍 안, 획의 끝이나 테두리, 획 위에만 장난을 넣는다. 그 글자에 실제로 있는 자음·모음만 말한다(예: 돈에는 ㅇ이 없다). 획을 다른 사물로 통째로 바꾸거나 지우지 않는다.',
  '제목에 없는 글자, 실제 인물, 캐릭터, 상표는 넣지 않는다. 죽음·재난·질병처럼 무거운 주제면 장난 대신 획의 굵기나 기울기로만 강조한다.',
].join('\n');

const tokensUsd = (u) => ((u.input_tokens ?? 0) * TEXT_MODEL.price.input + (u.output_tokens ?? 0) * TEXT_MODEL.price.output) / 1e6;
async function ask(opts) {
  const { data, usage } = await requestStructured({ model: TEXT_MODEL.id, reasoning: 'low', ...opts });
  if (usage) addSpend(tokensUsd(usage));
  return data;
}

const ownLines = (title) => title.split('\n').map((l) => l.trim()).filter(Boolean);

/**
 * 글자를 그리기 전에 정할 것을 채워 돌려줌. 사람이 쓴 아이디어는 그대로 두고, 이 제목으로 이미 정한 게 있으면 다시 묻지 않음
 * @param {string} title 꾸밈 표시를 뺀 제목
 */
export async function planLettering({ apiKey, title, story = '', typo: saved }) {
  const typo = dropRetired(saved);
  const known = typo.style !== 'auto' || typo.picked;
  const sameTitle = bare(typo.ideaFor) === bare(title);
  if (typo.idea.trim() && known && (sameTitle || typo.ideaBy === 'user')) {
    return sameTitle && typo.lines.length ? typo : { ...typo, ideaFor: title, lines: ownLines(title), keyWords: sameTitle ? typo.keyWords : '' };
  }
  const data = await ask({
    apiKey,
    instructions: PLAN_RULES,
    input: [
      `제목:\n${title}`,
      story ? `내용(참고만): ${story.slice(0, 500)}` : '',
      typo.style !== 'auto' ? `스타일은 ${typo.style} 로 정해져 있다.` : '',
    ].filter(Boolean).join('\n\n'),
    schemaName: 'cover_lettering',
    schema: PLAN_SCHEMA,
  });
  const lines = (data.lines ?? []).map((l) => String(l).trim()).filter(Boolean);
  return {
    ...typo,
    picked: LIVE_STYLES.some((t) => t.id === data.style) ? data.style : 'puffy',
    ...(typo.ideaBy === 'user' && typo.idea.trim() ? {} : { idea: String(data.idea ?? '').trim().slice(0, 400), ideaBy: 'ai' }),
    ideaFor: title,
    keyWords: String(data.key_words ?? '').trim(),
    // AI 가 글자를 바꿔 나눴으면 쓰지 않음
    lines: lines.join('').replace(/\s/g, '') === title.replace(/\s/g, '') ? lines : ownLines(title),
  };
}

// ── ② 그리기 ──────────────────────────────────

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** 글자색이 초록 계열이면 배경은 자홍, 아니면 초록 */
const greenish = (hex) => { const [r, g, b] = rgb(hex); return g - Math.max(r, b) > 20 || (g > 170 && g > r + 60); };

const COMPLEX = /[ㄲㄸㅃㅆㅉ]/;
/** 획이 빠지기 쉬운 겹모음·겹받침 글자는 자모를 풀어서 알려줌 */
function spelling(lines) {
  const L = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const V = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
  const T = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
  const parts = { ㅘ: 'ㅗ+ㅏ', ㅙ: 'ㅗ+ㅐ', ㅚ: 'ㅗ+ㅣ', ㅝ: 'ㅜ+ㅓ', ㅞ: 'ㅜ+ㅔ', ㅟ: 'ㅜ+ㅣ', ㅢ: 'ㅡ+ㅣ' };
  const out = new Map();
  for (const ch of lines.join('')) {
    const n = ch.charCodeAt(0) - 0xAC00;
    if (n < 0 || n > 11171) continue;
    const jamo = [L[Math.floor(n / 588)], V[Math.floor((n % 588) / 28)], T[n % 28]].filter(Boolean);
    if (jamo.some((j) => parts[j] || COMPLEX.test(j)) || (jamo[2] && jamo[2] !== 'ㅇ' && jamo[2] !== 'ㄴ')) {
      out.set(ch, jamo.map((j) => parts[j] ?? j).join('+'));
    }
  }
  return [...out].map(([ch, j]) => `${ch} = ${j}`).join(', ');
}

/** @returns {{prompt:string, shape:string}} */
export function letteringPrompt(typo, title) {
  const style = pickedStyle(typo);
  const color = typoColor(typo);
  const lines = typo.lines.length ? typo.lines : ownLines(title);
  const key = greenish(color) ? 'magenta (#FF00FF)' : 'green (#00FF00)';
  const [r, g, b] = rgb(color);
  const look = style.look.replace('{color}', color).replace('{line}', r * 0.3 + g * 0.59 + b * 0.11 < 110 ? 'white' : 'dark grey');
  const spell = spelling(lines);
  return {
    shape: style.shape,
    prompt: [
      'Hand-drawn Korean title lettering by a top Korean lettering artist, for a magazine-style Instagram cover. ONLY the lettering: no people, no scene, no frame, no extra words.',
      'The text must read exactly, with every Hangul syllable correct and complete:',
      ...lines.map((l, i) => `line ${i + 1}: "${l}"`),
      spell ? `Spelling guide, every stroke must be present: ${spell}.` : '',
      "Custom-drawn lettering, NOT a typed font: syllables differ a little in size, tilt and baseline and nest into each other's gaps so the title forms one lively, compact block. "
        + 'Keep a clear gap between words. It must be read instantly at thumbnail size.',
      style.shape === 'square'
        ? 'The block fills the whole square canvas with a small margin: lines are stacked tightly and every line reaches the full width.'
        : 'Each line nearly touches the left and right edges; make short lines bigger so every line reaches the full width. The lines are stacked tightly with tall letters, and the whole block is about 1.6 times as wide as it is tall.',
      `Style: ${look}.`,
      typo.keyWords ? `Key words to emphasise: ${typo.keyWords}.` : '',
      typo.idea.trim() ? `Playful details (Korean notes for the artist - follow them but never write them): ${typo.idea.trim()}` : '',
      'The playful details never break legibility: keep the skeleton of every consonant and vowel.',
      `Background: one perfectly flat solid pure ${key} colour edge to edge, no gradient, no texture, no shadow on it. Do not use that colour inside the lettering; open counters show the background.`,
    ].filter(Boolean).join('\n'),
  };
}

// ── ③ 배경 지우기 ───────────────────────────────

const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

/** 초록·자홍 단색 배경을 지우고 글자가 있는 부분만 잘라낸 PNG 주소. 배경이 단색이 아니면 null */
export function cutLettering(img) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, w, h);
  const px = data.data;
  const edge = [];
  for (let x = 0; x < w; x += 3) edge.push(x * 4, ((h - 1) * w + x) * 4);
  for (let y = 0; y < h; y += 3) edge.push(y * w * 4, (y * w + w - 1) * 4);
  const green = (i) => px[i + 1] - Math.max(px[i], px[i + 2]);
  const pink = (i) => Math.min(px[i], px[i + 2]) - px[i + 1];
  const isGreen = median(edge.map(green)) > median(edge.map(pink));
  const key = isGreen ? green : pink;
  const full = median(edge.map(key));
  if (full < 90 || edge.filter((i) => key(i) > full * 0.6).length < edge.length * 0.85) return null;
  let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
  const cols = new Uint32Array(w);
  const rows = new Uint32Array(h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const k = key(i);
      if (k > full * 0.12) {
        // 가장자리: 배경이 섞인 만큼 투명하게 하고, 섞인 배경색은 뺌
        px[i + 3] = Math.round(255 * Math.min(1, Math.max(0, (full * 0.8 - k) / (full * 0.68))));
        if (isGreen) px[i + 1] = Math.max(px[i], px[i + 2]);
        else { const lo = px[i + 1]; const d = Math.min(px[i], px[i + 2]) - lo; px[i] -= d; px[i + 2] -= d; }
      }
      if (px[i + 3] > 100) { cols[x] += 1; rows[y] += 1; }
    }
  }
  // 먼지 같은 점은 범위에서 뺌
  cols.forEach((n, x) => { if (n > 2) { x0 = Math.min(x0, x); x1 = x; } });
  rows.forEach((n, y) => { if (n > 2) { y0 = Math.min(y0, y); y1 = y; } });
  if (x1 - x0 < w * 0.2 || y1 - y0 < h * 0.08) return null;
  g.putImageData(data, 0, 0);
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(c, -x0, -y0);
  return out.toDataURL('image/png');
}

// ── ④ 글자 검사 ────────────────────────────────

const READ_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['lines'],
  properties: { lines: { type: 'array', items: { type: 'string' }, description: '그려진 글자를 줄마다 그대로' } },
};

/** 그려진 글자를 제목을 모르는 채로 읽음. 못 읽으면 '' (검사 못 함) */
export async function readLettering(img, apiKey) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const k = Math.min(1, 1000 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k) + 40;
  c.height = Math.round(h * k) + 40;
  const g = c.getContext('2d');
  g.fillStyle = '#9A9A9A'; // 흰 글자도 검은 글자도 보이게
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 20, 20, c.width - 40, c.height - 40);
  try {
    const data = await ask({
      apiKey,
      instructions: '손으로 그린 한글 제목의 맞춤 검사다. 그려진 획만 보고 한 글자씩 옮겨 적는다. 뜻이 통하게 고치거나 짐작하지 않는다. '
        + '획이 빠졌으면 빠진 그대로 적고(예: 최에서 ㅣ가 없으면 초), 숫자와 영어도 보이는 대로 적는다. 없는 글자 모양이거나 읽을 수 없는 글자만 □ 로 적는다. 하트·눈알·밑줄·화살표 같은 장식은 무시한다.',
      input: [{ role: 'user', content: [{ type: 'input_image', image_url: c.toDataURL('image/jpeg', 0.9), detail: 'high' }] }],
      schemaName: 'lettering_read',
      schema: READ_SCHEMA,
    });
    return (data.lines ?? []).join(' ').trim();
  } catch (e) {
    console.warn('글자 검사 실패', e);
    return '';
  }
}

/** 안내 문구: 제목과 글자 그림이 다르면 알려줌 (같거나 검사 못 했으면 '') */
export function letteringIssue(typo, title) {
  if (bare(typo.title) !== bare(title)) return '제목이 바뀌었는데 글자 그림은 예전 제목이에요. 글자를 다시 뽑아주세요.';
  if (typo.read && bare(typo.read.replace(/□/g, '0')) !== bare(title)) return `글자가 틀렸을 수 있어요. AI가 읽은 글: ${typo.read}`;
  return '';
}
