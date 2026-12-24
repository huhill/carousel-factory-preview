// 사진 찾기: 인터넷 전체(OpenAI 이미지 웹 검색) · 무료 공개 사진(Openverse · 위키미디어 공용)
// 결과 = { thumb, url, w, h, title, page, credit, badge, note }

import { TEXT_MODEL } from './config.js?v=20261224163159';
import { requestStructured } from './providers/openai-text.js?v=20261224163159';

const ENDPOINT = 'https://api.openai.com/v1/responses';
const OPENVERSE = 'https://api.openverse.org/v1/images/';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const SEARCH_USD = 0.01; // 웹 검색 1번 (2026-12 공식 가격표: 1,000번에 $10)
export const SEARCH_ESTIMATE = { web: '약 30원', free: '약 1원' };

/** 화면에 띄우거나 새 탭으로 열어도 되는 주소만 (javascript: 같은 주소 거름) */
const safeUrl = (u, data = false) => (/^https:\/\//i.test(u ?? '') || (data && /^data:image\/(png|jpeg|webp);/i.test(u ?? '')) ? u : '');
const tokenUsd = (u) => (u ? ((u.input_tokens ?? 0) * TEXT_MODEL.price.input + (u.output_tokens ?? 0) * TEXT_MODEL.price.output) / 1e6 : 0);
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^(www|m)\./, ''); } catch { return ''; } };
const cut = (t, n) => { const c = [...String(t ?? '').replace(/\s+/g, ' ').trim()]; return c.length > n ? `${c.slice(0, n - 1).join('')}…` : c.join(''); };

// ── 자동으로 넣은 출처 ─────────────────────────

const VIA = { flickr: 'Flickr', wikimedia: 'Wikimedia' };
/** 사진 찾기가 넣은 출처인지 (사진을 빼거나 바꾸면 같이 지움. 직접 적은 출처는 남김) */
export const isAutoCredit = (text) => /^(출처: [^\s]+\.[^\s]+|사진: .+ \([^()]+\))$/.test((text ?? '').trim());

const webCredit = (page) => { const h = hostOf(page); return h ? `출처: ${cut(h, 40)}` : ''; };
const freeCredit = (creator, license, source) => `사진: ${cut(creator || '작가 미상', 24)}, ${license} (${cut(VIA[source] ?? source, 14)})`;

// ── 인터넷 전체 ────────────────────────────────

const WEB_GUIDE = `카드뉴스 한 장에 넣을 사진을 이미지 검색으로 찾는다. 검색은 한 번만 한다.
카드에 영화, 드라마, 책, 인물, 장소, 물건의 이름이 있으면 그것이 바로 보이는 사진을 찾는다. 영화와 드라마는 장면 스틸(film still), 책은 표지, 인물은 얼굴이 보이는 사진.
이름이 없으면 카드의 핵심 장면을 눈에 보이는 사물이나 상황으로 바꿔 찾는다.
검색어는 짧게, 사진이 가장 많이 나올 언어로 쓴다. 답은 ok 한 단어.`;

export async function searchWeb({ apiKey, query, context }) {
  const input = query ? `이 검색어를 그대로 써서 찾는다: ${query}` : `[카드 내용]\n${context}`;
  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(90000),
      body: JSON.stringify({
        model: TEXT_MODEL.id, reasoning: { effort: 'none' }, instructions: WEB_GUIDE, input, store: false, max_output_tokens: 400,
        tools: [{ type: 'web_search', search_content_types: ['image'], image_settings: { max_results: 12 } }],
        tool_choice: 'required', max_tool_calls: 1, include: ['web_search_call.results'],
      }),
    });
  } catch (e) {
    if (e.name === 'TimeoutError') throw new Error('검색이 너무 오래 걸려 멈췄어요. 다시 시도해 주세요.');
    throw new Error('요청이 차단됐습니다. API 키와 네트워크 상태를 확인하세요.');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) throw new Error('API 키가 올바르지 않습니다.');
    throw new Error(`${res.status === 429 ? '요청 한도 초과 또는 크레딧 부족: ' : ''}${json?.error?.message || `HTTP ${res.status}`}`);
  }
  const calls = (json.output ?? []).filter((o) => o.type === 'web_search_call');
  const seen = new Set();
  const items = calls.flatMap((c) => c.results ?? []).filter((r) => r.type === 'image_result').map((r) => ({
    thumb: safeUrl(r.thumbnail_url, true) || safeUrl(r.image_url, true),
    url: safeUrl(r.image_url, true),
    w: r.image_width, h: r.image_height,
    title: cut(r.caption, 80),
    page: safeUrl(r.source_website_url),
    credit: webCredit(r.source_website_url),
    badge: hostOf(r.source_website_url),
  })).filter((r) => r.thumb && r.url && !seen.has(r.url) && seen.add(r.url));
  const used = calls.find((c) => c.action?.query)?.action.query ?? calls[0]?.action?.queries?.[0] ?? query;
  return { items, query: used, usd: calls.length * SEARCH_USD + tokenUsd(json.usage) };
}

// ── 무료 공개 사진 ─────────────────────────────

const WORDS_GUIDE = `무료 사진 사이트에서 카드뉴스 한 장에 어울리는 사진을 찾을 영어 검색어를 만든다.
query는 1~2단어, 사진 제목에 흔히 쓰이는 쉬운 말. 카드에 실제 인물, 장소, 동식물, 물건이 있으면 그 이름. 영화 장면과 책 표지는 이 사이트에 없으니, 그 내용을 떠올리게 하는 눈에 보이는 사물이나 장면으로 바꾼다.
backup은 query로 못 찾을 때 쓸 더 흔한 한 단어.`;
const WORDS_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['query', 'backup'],
  properties: { query: { type: 'string' }, backup: { type: 'string' } },
};
const LICENSES = { by: 'CC BY', 'by-sa': 'CC BY-SA', cc0: 'CC0', pdm: '퍼블릭 도메인' };

/** Openverse: 가입 없이 쓰면 하루 10번까지만 (2026-12 확인) */
async function openverse(q) {
  const res = await fetch(`${OPENVERSE}?${new URLSearchParams({ q, page_size: '20', license: 'cc0,pdm,by,by-sa' })}`, { referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { limit: res.status === 429 });
  return ((await res.json()).results ?? []).filter((r) => LICENSES[r.license]).map((r) => {
    const license = LICENSES[r.license] + (r.license.startsWith('by') && r.license_version ? ` ${r.license_version}` : '');
    return {
      thumb: safeUrl(r.thumbnail) || safeUrl(r.url), url: safeUrl(r.url), w: r.width ?? 0, h: r.height ?? 0,
      title: cut(r.title, 80), page: safeUrl(r.foreign_landing_url), who: r.creator, credit: freeCredit(r.creator, license, r.source), badge: license, share: r.license === 'by-sa',
    };
  });
}

const plain = (html) => new DOMParser().parseFromString(html ?? '', 'text/html').body.textContent.trim();

/** 위키미디어 공용. 검색이 붐빈다는 답이 잦아 한 번만 묻고, 되면 더함 */
async function commons(q) {
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', origin: '*',
    generator: 'search', gsrsearch: `${q} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '20',
    prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '1920', iiextmetadatafilter: 'LicenseShortName|Artist|Restrictions',
  });
  const res = await fetch(`${COMMONS}?${params}`, { referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(json.error.code);
  return (json.query?.pages ?? []).sort((x, y) => x.index - y.index).map((p) => {
    const info = p.imageinfo?.[0] ?? {};
    const meta = info.extmetadata ?? {};
    const name = meta.LicenseShortName?.value ?? '';
    if (!/^image\/(jpeg|png|webp)$/.test(info.mime) || !/^(CC0|CC BY(-SA)? \d|Public domain)/i.test(name) || /trademark/i.test(meta.Restrictions?.value ?? '')) return null;
    const license = /^public/i.test(name) ? LICENSES.pdm : cut(name, 14);
    const who = plain(meta.Artist?.value);
    const url = safeUrl(info.thumburl) || safeUrl(info.url);
    return {
      thumb: url.replace('/1920px-', '/500px-'), url, w: info.width, h: info.height,
      title: cut(p.title.replace(/^File:|\.\w+$/g, ''), 80), page: safeUrl(info.descriptionurl), who, credit: freeCredit(who, license, 'wikimedia'), badge: license, share: /-SA/.test(name),
    };
  }).filter(Boolean);
}

/** 두 곳의 결과를 번갈아 섞음. 같은 사람의 비슷한 사진은 두 장까지 */
function mix(lists) {
  const out = [];
  const count = new Map();
  for (let i = 0; i < 20; i++) {
    for (const list of lists) {
      const r = list[i];
      if (!r?.url || !r.thumb || Math.max(r.w, r.h) < 640) continue;
      const key = `${r.who}|${r.title.replace(/[\d\s()_.-]+/g, '').slice(0, 14)}`;
      if ((count.get(key) ?? 0) >= 2) continue;
      count.set(key, (count.get(key) ?? 0) + 1);
      out.push(r);
    }
  }
  // 조건이 붙는 사진(BY-SA: 결과물도 같은 조건으로 공개)은 뒤로
  return out.sort((a, b) => a.share - b.share).slice(0, 12);
}

export async function searchFree({ apiKey, query, context }) {
  let usd = 0;
  let words = { query, backup: '' };
  // 영어로 직접 적은 검색어는 그대로, 아니면 AI 가 영어 검색어로 바꿈
  if (!query || /[^\x20-\x7e]/.test(query)) {
    const { data, usage } = await requestStructured({
      apiKey, model: TEXT_MODEL.id, reasoning: 'none', instructions: WORDS_GUIDE, schemaName: 'photo_words', schema: WORDS_SCHEMA,
      input: query ? `[찾는 것]\n${query}` : `[카드 내용]\n${context}`,
    });
    usd = tokenUsd(usage);
    words = data;
  }
  const got = await Promise.allSettled([openverse(words.query), commons(words.query)]);
  const lists = got.map((g) => (g.status === 'fulfilled' ? g.value : []));
  let items = mix(lists);
  let used = words.query;
  if (items.length < 3 && words.backup) {
    const more = mix([await openverse(words.backup).catch(() => [])]);
    if (more.length > items.length) { items = more; used = words.backup; }
  }
  if (!items.length && got.some((g) => g.status === 'rejected')) {
    // 검색어 만드는 데 든 비용은 이미 나감
    const message = got[0].reason?.limit ? "무료 사진 검색은 하루 10번쯤까지만 돼요. 내일 다시 찾거나 '인터넷 전체'로 찾아 주세요." : '무료 사진 사이트에 연결하지 못했어요. 잠시 뒤에 다시 찾아 주세요.';
    throw Object.assign(new Error(message), { usd });
  }
  return { items, query: used, usd };
}

// ── 원본 가져오기 ──────────────────────────────

/** 원본을 파일로. 그 사이트가 막아 두었으면 null (화면 표시만 되고 카드에는 못 넣음) */
export function fetchPhoto(url, timeout = 12000) {
  return new Promise((resolve) => {
    const img = new Image();
    const done = (v) => { clearTimeout(timer); img.onload = img.onerror = null; resolve(v); };
    const timer = setTimeout(() => { done(null); img.src = ''; }, timeout);
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => done(null);
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        const k = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight));
        c.width = Math.round(img.naturalWidth * k);
        c.height = Math.round(img.naturalHeight * k);
        const ctx = c.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const type = /\.png(\?|$)|^data:image\/png/i.test(url) ? 'image/png' : 'image/jpeg'; // PNG 는 투명 배경을 지킴
        c.toBlob((b) => done(b ? new File([b], 'photo', { type }) : null), type, 0.92);
      } catch { done(null); }
    };
    img.src = url;
  });
}
