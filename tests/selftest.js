// 카드뉴스 공장 자체 검사: 카드 그림(픽셀 해시) + 기능 점검을 자동으로 돌리고 결과를 한 줄로 요약.
// 실제 OpenAI 호출은 하지 않고 가짜 응답을 씁니다.

const RECORD = new URLSearchParams(location.search).has('record');
const frame = document.getElementById('app');
const logEl = document.getElementById('log');
const log = (line) => { logEl.textContent += `${line}\n`; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── 이 브라우저의 저장 내용 백업 / 복원 ──
const backup = {};
for (const k of Object.keys(localStorage)) backup[k] = localStorage.getItem(k);
function restoreStorage() {
  for (const k of Object.keys(localStorage)) if (!(k in backup)) localStorage.removeItem(k);
  for (const [k, v] of Object.entries(backup)) localStorage.setItem(k, v);
}

// ── 검사용 작성 내용 ──
const BASE_BODIES = [
  { text: '새로운 습관은 ==하루 10분==이면 충분합니다. 작게 시작해서 **꾸준히** 이어가 보세요.', layout: 'basic', credit: '김영사', schedule: null },
  { text: '긴 설명이 필요한 장입니다. ==핵심 구절==을 강조하고, 나머지 문장은 흐린 배경 위에 흰 글씨로 표시됩니다. 두 줄 이상 길게 써서 줄바꿈과 글자 크기 맞춤까지 함께 확인합니다.', layout: 'emphasis', credit: 'ⓒ Unsplash', schedule: null },
  {
    text: '', layout: 'schedule', credit: '',
    schedule: {
      bandColor: '#D9583B', captionColor: '#D9583B', captions: '본 행사는 선착순으로 접수됩니다.\n관련 안내는 개별 문자로 드립니다.',
      rows: [
        { label: '일시', value: '2026년 12월 16일(수) 오후 7시 - 9시' },
        { label: '장소', value: '명동 대성당 꼬스트홀\n서울 중구 명동길 74' },
        { label: '진행', value: '평화방송〈행복을 여는 아침〉\n**오수진 아가다** CPBC 진행자' },
      ],
    },
  },
  { text: '출처가 없는 기본형 장입니다.', layout: 'basic', credit: '', schedule: null },
];

const draft = (extra = {}) => ({
  title: '지금 다시 읽는\n==『정의란 무엇인가』==',
  cta: '지금 **가까운 서점**에서\n만나보세요',
  bodies: BASE_BODIES,
  sizePreset: 'ig-portrait', customW: 1080, customH: 1350,
  settings: {},
  caption: '캡션 본문입니다.', hashtags: '#카드뉴스 #테스트',
  ...extra,
});

const SCENARIOS = {
  base: draft(),
  square_align_colors: draft({
    sizePreset: 'ig-square',
    settings: {
      align: { title: 'center', body: 'right', cta: 'left', credit: 'center' },
      colors: { bg: '#1F2A44', mark: '#028BCC', ctaBg: '#E83000' },
    },
  }),
  book700_noimages: draft({ sizePreset: 'book-700', settings: { bodyImages: false, align: { credit: 'right' } } }),
  // 썸네일 형식 5종 (콜라주는 그림자 픽셀이 매번 미세하게 달라 기능 점검에서 확인) (출처 포함)
  cover_classic_credit: draft({ coverLayout: 'classic', coverCredit: '김영사' }),
  cover_center: draft({ coverLayout: 'center', coverCredit: '김영사', settings: { align: { title: 'center', credit: 'center' } } }),
  cover_band: draft({ coverLayout: 'band', coverCredit: '김영사' }),
  cover_box: draft({ coverLayout: 'box', coverCredit: '김영사', sizePreset: 'ig-square', settings: { colors: { coverPanel: '#1D1D1F' } } }),
  cover_split: draft({ coverLayout: 'split', coverCredit: '김영사', settings: { colors: { coverPanel: '#E83000' } } }),
  // 보조 문구 (제목 밑 작은 글씨)
  cover_classic_sub: draft({ coverLayout: 'classic', coverSubtitle: '단톡방 침묵의 심리학, 방관자 효과' }),
  cover_band_sub: draft({ coverLayout: 'band', coverSubtitle: '단톡방 침묵의 심리학, 방관자 효과' }),
};

// 검사용 저장소(IndexedDB)는 매번 비움 (실제 작업 보관본과는 이름이 다름)
function resetTestDb() {
  try { indexedDB.deleteDatabase('cardnews-selftest'); } catch { /* 없음 */ }
}

// ── iframe 로 앱 띄우기 ──
async function openApp(state) {
  // 실제 마우스 포인터가 검사 화면 위에 있으면 :hover 스타일이 섞이므로 포인터 입력을 막음
  // (검사 동작은 스크립트로 직접 이벤트를 보내서 영향 없음)
  frame.style.pointerEvents = 'none';
  localStorage.clear();
  localStorage.setItem('cardnews.draft.v1', JSON.stringify(state));
  resetTestDb();
  frame.src = `../index.html?selftest=${Date.now()}`;
  await new Promise((r) => { frame.onload = r; });
  const win = frame.contentWindow;
  const doc = win.document;
  for (let i = 0; i < 100 && !doc.querySelector('.slide-card canvas'); i++) await sleep(50);
  await win.document.fonts.ready;
  await settle(win, 1500);
  // 설정 서랍이 열려 있으면 닫기 (키가 없으면 자동으로 열림)
  if (!doc.getElementById('settingsDrawer').hidden) doc.getElementById('settingsToggle').click();
  await settle(win, 300);
  win.confirm = () => true;
  return win;
}

async function settle(win, ms = 300) {
  await sleep(ms);
  for (let i = 0; i < 3; i++) await new Promise((r) => win.requestAnimationFrame(r));
}

async function hashCanvas(canvas) {
  const ctx = canvas.getContext('2d');
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${canvas.width}x${canvas.height}:${hex}`;
}

async function hashCards(win) {
  const out = {};
  for (const card of win.document.querySelectorAll('.slide-card')) {
    out[card.dataset.id] = await hashCanvas(card.querySelector('canvas'));
  }
  return out;
}

function vboxOff(doc, win) {
  const v = doc.getElementById('reelsVoice');
  if (v?.checked) { v.checked = false; v.dispatchEvent(new win.Event('change')); }
}

const MOTION_SCRIPT = {
  props: Array.from({ length: 8 }, (_, i) => ({ id: i + 1, name: `소품${i + 1}`, drawing: 'a box' })),
  backdrops: { A: 'street', B: 'sea' },
  scenes: [['hook', 'A', 1], ['number', 'paper', 5], ['ending', 'accent', 2]].map(([type, bg, prop]) => ({
    type, bg, say: ['검사용 자막 606'], emph: '자막', camera: 'in',
    number: type === 'number' ? { value: '606', unit: '만 부', label: '검사' } : { value: '', unit: '', label: '' },
    actors: [{ prop, at: 0, place: 'left', height: 'ground', size: 'l', enter: 'pop', loop: 'none', count: 2 }],
  })),
};

const CURATION_TEXT = '혼자 읽기 좋은 책 추천\n1. 첫째 책 - 가 저자. 짧은 글이라 자기 전에 한 편씩 읽기 편하다.\n2. 둘째 책 - 나 저자. 그림이 많아 글이 부담스러운 날에 좋다.\n3. 셋째 책 - 다 저자. 산책 이야기라 읽고 나면 걷고 싶어진다.';
const CURATION_REPLY = {
  items: ['첫째 책', '둘째 책', '셋째 책'].map((name, i) => ({ evidence: [`${name} - ${'가나다'[i]} 저자`], name, reason: i === 2 ? '' : `${name}을 고른 이유예요.`, meta: `${'가나다'[i]} 저자` })),
  list_title: '혼자 읽는 책 3권', title: '혼자 읽기 좋은\n책 3권', slides: undefined,
};

// ── 가짜 OpenAI 응답 ──
function mockOpenAI(win) {
  win.__calls = [];
  win.__bodies = [];
  const real = win.fetch.bind(win);
  win.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (!u.includes('api.openai.com')) return real(url, opts);
    win.__calls.push(u.split('/v1/')[1]);
    if (u.includes('/realtime/client_secrets')) {
      return new win.Response(JSON.stringify({ value: 'ek_test', expires_at: 0 }), { status: 200 });
    }
    if (u.includes('/responses')) {
      win.__bodies.push(String(opts.body ?? ''));
      if (String(opts.body ?? '').includes('"web_search"')) {
        const photo = win.document.createElement('canvas');
        photo.width = 640; photo.height = 400;
        photo.getContext('2d').fillRect(0, 0, 640, 400);
        const src = photo.toDataURL('image/jpeg');
        const item = (image_url, page) => ({ type: 'image_result', caption: '<b>굵게</b>', image_url, thumbnail_url: src, image_width: 640, image_height: 400, source_website_url: page });
        return new win.Response(JSON.stringify({
          output: [{ type: 'web_search_call', action: { query: '찾은 말' }, results: [item('javascript:alert(1)', ''), item(src, 'https://www.example.com/a'), item('https://localhost:1/none.jpg', 'https://m.example.org/b')] }],
          usage: { input_tokens: 1000, output_tokens: 50 },
        }), { status: 200 });
      }
      const data = {
        title: '테스트 타이틀', cta: '테스트 CTA',
        slides: [
          { layout: 'basic', text: '첫 번째 본문입니다.', rows: [], captions: [] },
          { layout: 'basic', text: '두 번째 본문입니다.', rows: [], captions: [] },
          { layout: 'schedule', text: '', rows: [{ label: '일시', value: '12월 1일' }], captions: ['안내'] },
        ],
        caption: '테스트 캡션', hashtags: ['#테스트', '해시'],
      };
      if (String(opts.body ?? '').includes('"name":"motion_reel"')) Object.assign(data, MOTION_SCRIPT);
      if (String(opts.body ?? '').includes('"name":"curation"')) Object.assign(data, CURATION_REPLY);
      return new win.Response(JSON.stringify({
        status: 'completed',
        output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(data) }] }],
        usage: { input_tokens: 1000, output_tokens: 500 },
      }), { status: 200 });
    }
    const c = win.document.createElement('canvas');
    c.width = 96; c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = '#4a6b8a'; x.fillRect(0, 0, 96, 64);
    if (String(opts.body?.get?.('prompt') ?? opts.body ?? '').includes('prop sheet')) { // 초록 배경에 소품 4개
      c.width = 256; c.height = 384;
      x.fillStyle = '#00ff00'; x.fillRect(0, 0, 256, 384);
      x.fillStyle = '#c33'; x.fillRect(30, 30, 70, 130); x.fillRect(160, 40, 60, 100);
      x.fillStyle = '#239'; x.fillRect(30, 230, 70, 120); x.fillRect(150, 220, 80, 140);
    }
    return new win.Response(JSON.stringify({
      data: [{ b64_json: c.toDataURL('image/png').split(',')[1] }],
      usage: { input_tokens: 300, input_tokens_details: { text_tokens: 300, image_tokens: 0 }, output_tokens: 1300 },
    }), { status: 200 });
  };
}

async function testPng(win, w, h, color) {
  const c = win.document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = color; x.fillRect(0, 0, w, h);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  return new win.File([blob], 'test.png', { type: 'image/png' });
}

/** 앱 안쪽 모듈을 검사에서 쓰게 연결 (tests/hook.js) */
async function loadHook(win) {
  const doc = win.document;
  if (!win.__hook) {
    const v = doc.querySelector('script[src*="app.js"]').src.split('app.js')[1];
    const tag = doc.createElement('script');
    tag.type = 'module';
    tag.src = `tests/hook.js${v}`;
    doc.head.append(tag);
    for (let i = 0; i < 60 && !win.__hook; i++) await sleep(50);
  }
  return win.__hook;
}

// 카드 글자 편집 시작 (글자 위치를 위에서 아래로 훑어서 찾음)
async function startEditing(win, card) {
  const cv = card.querySelector('canvas');
  const ed = card.querySelector('.inline-edit');
  card.scrollIntoView({ block: 'center' });
  await settle(win, 100);
  const r = cv.getBoundingClientRect();
  for (let f = 0.3; f < 0.98 && ed.hidden; f += 0.01) {
    cv.dispatchEvent(new win.MouseEvent('click', { clientX: r.left + r.width * 0.25, clientY: r.top + r.height * f, bubbles: true }));
    await sleep(20);
  }
  return ed;
}

// ── 기능 점검 ──
const CHECKS = [
  ['카드 수와 형식', async (win, doc) => {
    const ids = [...doc.querySelectorAll('#slides > *')].map((e) => e.dataset.id);
    const labels = [...doc.querySelectorAll('.slide-card .layout-select')].filter((s) => !s.hidden).map((s) => s.value);
    return `${ids.join(',')} | ${labels.join(',')}`;
  }],
  ['크기 목록', async (win, doc) => [...doc.getElementById('sizePreset').options].map((o) => o.value).join(',')],
  ['글자 수 (꾸밈 기호 제외)', async (win, doc) => doc.querySelector('[data-id="body-1"] .counter').textContent],
  ['출처 칸 표시 범위', async (win, doc) => [...doc.querySelectorAll('.slide-card')]
    .map((c) => `${c.dataset.id}:${c.querySelector('.credit-row').hidden ? '-' : 'o'}`).join(',')],
  ['설정 열기·닫기 / 정렬 / 색', async (win, doc) => {
    doc.getElementById('settingsToggle').click();
    const open = !doc.getElementById('settingsDrawer').hidden;
    doc.querySelector('#alignRows .seg[data-key="title"] button[data-align="right"]').click();
    const active = doc.querySelector('#alignRows .seg[data-key="title"] .active').dataset.align;
    const input = doc.querySelector('.color-item[data-key="bg"] input');
    input.value = '#000000';
    input.dispatchEvent(new win.Event('input', { bubbles: true }));
    const auto = doc.querySelector('.color-item[data-key="text"] .color-hex').textContent;
    doc.getElementById('resetColors').click();
    doc.body.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true }));
    const closed = doc.getElementById('settingsDrawer').hidden;
    return `open=${open} align=${active} auto=${auto} closed=${closed}`;
  }],
  ['API 키 표시', async (win, doc) => {
    const k = doc.getElementById('apiKey');
    k.value = 'sk-selftest-dummy';
    k.dispatchEvent(new win.Event('input'));
    const dot = !doc.getElementById('keyState').hidden;
    doc.getElementById('clearKey').click();
    const without = !doc.getElementById('keyState').hidden;
    k.value = 'sk-selftest-dummy';
    k.dispatchEvent(new win.Event('input'));
    return `키있음 점=${dot} 키없음 점=${without}`;
  }],
  ['형광펜·굵게 버튼', async (win, doc) => {
    const card = doc.querySelector('[data-id="body-4"]');
    const ed = await startEditing(win, card);
    if (ed.hidden) return 'FAIL: 편집이 열리지 않음';
    const removeHidden = win.getComputedStyle(card.querySelector('[data-act="remove"]')).display === 'none';
    const i = ed.value.indexOf('출처가');
    ed.setSelectionRange(i, i + 3);
    card.querySelector('.fmt-mark').dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    const j = ed.value.indexOf('기본형');
    ed.setSelectionRange(j, j + 3);
    card.querySelector('.fmt-bold').dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    const v = ed.value;
    ed.blur();
    await settle(win, 200);
    return `${v} | 삭제버튼숨김=${removeHidden} | 편집종료=${ed.hidden}`;
  }],
  ['출처 입력 저장', async (win, doc) => {
    const inp = doc.querySelector('[data-id="body-4"] .credit-input');
    inp.value = '테스트 출처';
    inp.dispatchEvent(new win.Event('input'));
    await settle(win, 500);
    return JSON.parse(win.localStorage.getItem('cardnews.draft.v1')).bodies[3].credit;
  }],
  ['사진 넣기·빼기·크기', async (win, doc) => {
    const card = doc.querySelector('[data-id="body-1"]');
    const dt = new win.DataTransfer();
    dt.items.add(await testPng(win, 800, 600, '#2e7d32'));
    const inp = card.querySelector('[data-act="upload"] input');
    inp.files = dt.files;
    inp.dispatchEvent(new win.Event('change'));
    await settle(win, 600);
    const swapped = card.querySelector('[data-act="upload"]').hidden && !card.querySelector('[data-act="clear"]').hidden;
    const usage = card.querySelector('.usage').textContent;
    const base = doc.getElementById('toneLabel').textContent;
    const zoom = card.querySelector('.zoom-row input');
    zoom.value = 150;
    zoom.dispatchEvent(new win.Event('input'));
    await settle(win, 200);
    const pct = card.querySelector('.zoom-row output').textContent;
    // 그냥 휠은 화면 스크롤(그림 그대로), Ctrl+휠만 크기 조정
    const canvas = card.querySelector('canvas');
    const box = canvas.getBoundingClientRect();
    const roll = async (ctrlKey) => {
      const e = new win.WheelEvent('wheel', { deltaY: 200, ctrlKey, clientX: box.left + box.width / 2, clientY: box.top + box.height * 0.25, bubbles: true, cancelable: true });
      canvas.dispatchEvent(e);
      await settle(win, 200);
      return `${card.querySelector('.zoom-row output').textContent}${e.defaultPrevented ? '' : '(스크롤)'}`;
    };
    const wheel = `${await roll(false)},${await roll(true)}`;
    card.querySelector('[data-act="clear"]').click();
    await settle(win, 200);
    const back = !card.querySelector('[data-act="upload"]').hidden;
    return `swap=${swapped} usage=${usage} tone=${base} zoom=${pct} 휠=${wheel} back=${back}`;
  }],
  ['순서 끌어서 바꾸기', async (win, doc) => {
    const a = doc.querySelector('[data-id="body-1"]');
    const b = doc.querySelector('[data-id="body-4"]');
    a.scrollIntoView({ block: 'start' });
    await settle(win, 100);
    const h = a.querySelector('.drag-handle').getBoundingClientRect();
    const t = b.getBoundingClientRect();
    a.querySelector('.drag-handle').dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, clientX: h.left + 5, clientY: h.top + 5, button: 0 }));
    win.dispatchEvent(new win.PointerEvent('pointermove', { clientX: h.left + 30, clientY: h.top + 30 }));
    win.dispatchEvent(new win.PointerEvent('pointermove', { clientX: t.left + t.width / 2, clientY: t.top + t.height / 2 }));
    win.dispatchEvent(new win.PointerEvent('pointerup', {}));
    await settle(win, 200);
    return [...doc.querySelectorAll('#slides > .slide-card')].map((e) => e.dataset.id).join(',');
  }],
  ['장 추가·삭제', async (win, doc) => {
    const n0 = doc.querySelectorAll('.slide-card').length;
    doc.querySelector('.add-slide').click();
    await settle(win, 300);
    const n1 = doc.querySelectorAll('.slide-card').length;
    const last = [...doc.querySelectorAll('.slide-card')].filter((c) => c.dataset.id.startsWith('body-')).pop();
    last.querySelector('[data-act="remove"]').click();
    await settle(win, 300);
    return `${n0}→${n1}→${doc.querySelectorAll('.slide-card').length}`;
  }],
  ['일정 공지 편집 창', async (win, doc) => {
    const card = doc.querySelector('[data-id="body-3"]');
    const ed = await startEditing(win, card);
    const open = doc.getElementById('scheduleDialog').open;
    const rows = doc.querySelectorAll('#scheduleEditor .sched-row').length;
    doc.getElementById('scheduleDone').click();
    await settle(win, 100);
    return `open=${open} rows=${rows} closed=${!doc.getElementById('scheduleDialog').open} editor=${ed.hidden}`;
  }],
  ['이미지 생성 (가짜 응답)', async (win, doc) => {
    mockOpenAI(win);
    const label = doc.getElementById('generate').textContent;
    doc.getElementById('generate').click();
    for (let i = 0; i < 100 && !doc.getElementById('loader').hidden; i++) await sleep(50);
    for (let i = 0; i < 100 && doc.getElementById('loader').hidden === false; i++) await sleep(50);
    await settle(win, 600);
    const after = doc.getElementById('generate').textContent;
    const usage = [...doc.querySelectorAll('.slide-card .usage')].filter((u) => !u.hidden).length;
    return `${label} → ${after} | 실사용표시=${usage} | 호출=${win.__calls.sort().join(',')}`;
  }],
  ['전부 다시 그리기 (가짜 응답)', async (win, doc) => {
    const btn = doc.getElementById('redrawAll');
    const label = btn.textContent;
    const shown = !btn.hidden;
    const before = win.__calls.length;
    btn.click();
    for (let i = 0; i < 100 && !doc.getElementById('loader').hidden; i++) await sleep(50);
    for (let i = 0; i < 100 && doc.getElementById('loader').hidden === false; i++) await sleep(50);
    await settle(win, 600);
    return `보임=${shown} ${label} → 호출=${win.__calls.length - before} 남은생성=${doc.getElementById('generate').textContent}`;
  }],
  ['해시태그 최대 5개', async (win) => {
    const v = new URL(win.document.querySelector('script[type="module"]').src).search;
    const { normalizeComposition } = await import(`../js/compose.js${v}`);
    const r = normalizeComposition({ slides: [], hashtags: ['#a', 'b', '#c', '#d', '#e', '#f', '#g', '#h'] });
    return r.hashtags.join(' ');
  }],
  ['원문으로 구성 · 기본 (가짜 응답)', async (win, doc) => {
    doc.getElementById('composeOpen').click();
    const src = doc.getElementById('composeSource');
    src.value = '검사용 원문입니다. '.repeat(10);
    src.dispatchEvent(new win.Event('input'));
    const before = win.__calls.length;
    doc.getElementById('composeRun').click();
    for (let i = 0; i < 100 && doc.getElementById('composeDialog').open; i++) await sleep(50);
    await settle(win, 600);
    const body = win.__bodies.at(-1);
    const ids = [...doc.querySelectorAll('.slide-card .layout-select')].filter((s) => !s.hidden).map((s) => s.value).join(',');
    const ctaEmpty = [...doc.querySelectorAll('.cta-empty-hint')].some((h) => !h.hidden);
    return `${ids} | 호출=${win.__calls.length - before} 이야기지시문=${body.includes('친구에게 보내고 싶게')} 원문만=${body.includes('원문 속 사례와 사실만')} 최대9장=${body.includes('최대 9장')} | 끝장빔=${ctaEmpty} 캡션=${!doc.getElementById('captionPanel').hidden} ${doc.getElementById('captionTags').value}`;
  }],
  ['공지 자동 판별 → 일정 장', async (win, doc) => {
    const { looksLikeNotice } = await import(`../js/notice.js${new URL(win.document.querySelector('script[type="module"]').src).search}`);
    const table = '김장 원데이클래스를 엽니다. 절인 배추와 양념은 준비해 둡니다.\n일시: 1월 16일(토) 오전 11시\n장소: 동네부엌 1층\n인원: 선착순 12명';
    const prose = '동네책방에서 북토크를 엽니다. 1월 22일 금요일 저녁 7시, 선착순 20명만 모십니다. 참가비는 만 원이고 신청은 메시지로 받습니다.';
    const news = '구립도서관이 지난 12월 5일부터 밤 10시까지 문을 열었다. 이용자가 석 달 새 두 배로 늘었고, 가장 붐빈 시간은 오후 8시였다.';
    const past = '1969년 8월 15일, 한 농장에서 음악 축제가 열렸다. 입장료를 받을 생각이었지만 40만 명이 몰려 울타리가 무너졌다.';
    const guess = [table, prose, news, past].map((t) => (looksLikeNotice(t) ? '공지' : '이야기')).join(',');
    doc.getElementById('composeOpen').click();
    const wrote = doc.getElementById('composeSource').value;
    doc.getElementById('composeSource').value = table;
    doc.getElementById('composeSource').dispatchEvent(new win.Event('input'));
    const hint = doc.getElementById('composeLength').textContent;
    doc.getElementById('composeRun').click();
    for (let i = 0; i < 100 && doc.getElementById('composeDialog').open; i++) await sleep(50);
    await settle(win, 600);
    const body = win.__bodies.at(-1);
    const made = [...doc.querySelectorAll('.slide-card .layout-select')].some((x) => !x.hidden && x.value === 'schedule');
    doc.getElementById('composeSource').value = wrote; // 다음 검사가 이 원문으로 다시 구성
    return `${guess} | ${hint} | 공지지시문=${body.includes('행사·공지·제품 글')} 일정허용=${body.includes('일정 장(schedule): 허용')} 일정장=${made}`;
  }],
  ['원문으로 구성 · 공지 (가짜 응답)', async (win, doc) => {
    doc.getElementById('composeOpen').click();
    const kind = doc.getElementById('composeKind');
    const kinds = [...kind.options].map((o) => o.textContent).join('/');
    kind.value = 'notice';
    const before = win.__calls.length;
    doc.getElementById('composeRun').click();
    for (let i = 0; i < 100 && doc.getElementById('composeDialog').open; i++) await sleep(50);
    await settle(win, 600);
    const body = win.__bodies.at(-1);
    kind.value = 'auto';
    return `${kinds} | 호출=${win.__calls.length - before} 공지지시문=${body.includes('행사·공지·제품 글')} 이야기지시문=${body.includes('친구에게 보내고 싶게')}`;
  }],
  ['빈 CTA 검사', async (win) => {
    const v = new URL(win.document.querySelector('script[type="module"]').src).search;
    const { renderSlide } = await import(`../js/render.js${v}`);
    const { fontById } = await import(`../js/fonts.js${v}`);
    const c = document.createElement('canvas');
    const fonts = { title: fontById('pretendard'), body: fontById('pretendard') };
    const r = renderSlide(c, { kind: 'cta', layout: 'logo', text: '', account: '' }, { width: 1080, height: 1350, fonts, logo: null });
    // 위쪽 40%에 배경색 아닌 점이 없어야 함 (안내 문구가 찍히지 않음)
    const ctx = c.getContext('2d');
    const bg = ctx.getImageData(5, 5, 1, 1).data.join();
    const top = ctx.getImageData(0, 0, c.width, Math.round(c.height * 0.4)).data;
    let ink = 0;
    for (let i = 0; i < top.length; i += 4) if (`${top[i]},${top[i + 1]},${top[i + 2]},${top[i + 3]}` !== bg) ink++;
    return `글상자=${r.textBoxes.length} 위쪽잉크=${ink}`;
  }],
  ['내보낼 때 이미지 안내 문구 없음', async (win) => {
    const v = new URL(win.document.querySelector('script[type="module"]').src).search;
    const { renderSlide } = await import(`../js/render.js${v}`);
    const { fontById } = await import(`../js/fonts.js${v}`);
    const fonts = { title: fontById('pretendard'), body: fontById('pretendard') };
    // 그림 없는 기본형 본문: 화면용에는 '이미지 생성 전'이 찍히고, 내보내기용은 빈 배경만
    const draw = (exporting, text = '검사') => {
      const c = document.createElement('canvas');
      renderSlide(c, { kind: 'body', layout: 'basic', text, image: null, index: 2, total: 4 }, { width: 1080, height: 1350, fonts, logo: null, bodyImages: true, exporting });
      return c.getContext('2d').getImageData(0, 0, c.width, Math.round(c.height * 0.45)).data;
    };
    const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 8) n++; return n; };
    const screen = draw(false);
    const out = draw(true);
    // 배경(밝은 본문색)과 모눈은 밝고, 문구만 진함 → 진한 점 수로 문구가 있는지 봄
    const darkDots = (d) => { let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 200) n++; return n; };
    return `차이있음=${diff(screen, out) > 50} 화면문구=${darkDots(screen) > 0} 내보내기문구점=${darkDots(out)}`;
  }],
  ['본문이 길어도 글자 크기 유지', async (win) => {
    const v = new URL(win.document.querySelector('script[type="module"]').src).search;
    const { renderSlide } = await import(`../js/render.js${v}`);
    const { fontById } = await import(`../js/fonts.js${v}`);
    const fonts = { title: fontById('pretendard'), body: fontById('pretendard') };
    const size = (layout, bodyImages, n) => {
      const text = Array.from({ length: n }, (_, i) => `${i + 1}번째 줄`).join('\n');
      const r = renderSlide(document.createElement('canvas'), { kind: 'body', layout, text, credit: '시험', image: null, index: 2, total: 4, textPos: 'bottom' }, { width: 1080, height: 1350, fonts, logo: null, bodyImages });
      const b = r.textBoxes.find((t) => t.field === 'text');
      return `${Math.round(b.size)}${r.overflow ? '!' : ''}${b.y + b.h > 1350 ? ' 잘림' : ''}`;
    };
    return `기본형 ${[3, 5, 6, 9].map((n) => size('basic', true, n))} 그림없음 ${size('basic', false, 8)} 텍스트강조 ${size('emphasis', true, 14)} 이미지강조 ${size('image', true, 9)}`;
  }],
  ['릴스 영상 만들기 (MP4)', async (win, doc) => {
    let saved = null;
    const origClick = win.HTMLAnchorElement.prototype.click;
    const origCreate = win.URL.createObjectURL;
    const blobs = new Map();
    win.URL.createObjectURL = (b) => { const u = origCreate.call(win.URL, b); blobs.set(u, b); return u; };
    win.HTMLAnchorElement.prototype.click = function click() { saved = { name: this.download, blob: blobs.get(this.href) }; };
    doc.getElementById('reelsOpen').click();
    const opened = doc.getElementById('reelsDialog').open;
    doc.getElementById('reelsDuration').value = '2';
    doc.getElementById('reelsDuration').dispatchEvent(new win.Event('change'));
    const summary = doc.getElementById('reelsSummary').textContent;
    doc.getElementById('reelsRun').click();
    for (let i = 0; i < 1200 && !saved && doc.getElementById('reelsError').hidden; i++) await sleep(50);
    win.HTMLAnchorElement.prototype.click = origClick;
    win.URL.createObjectURL = origCreate;
    if (!saved) return `FAIL: ${doc.getElementById('reelsError').textContent || '시간 초과'}`;
    const head = new Uint8Array(await saved.blob.slice(0, 12).arrayBuffer());
    const ftyp = String.fromCharCode(...head.slice(4, 8));
    const mobileHidden = win.matchMedia('(max-width: 860px), (pointer: coarse)').matches
      ? win.getComputedStyle(doc.getElementById('reelsOpen')).display === 'none' : 'desktop';
    return `opened=${opened} ${summary} | ${saved.name.replace(/\d{8}/, 'YYYYMMDD')} ${saved.blob.type} ${ftyp} ${saved.blob.size > 50000} | mobile=${mobileHidden}`;
  }],
  ['모션그래픽 릴스 (가짜 응답)', async (win, doc) => {
    const $ = (id) => doc.getElementById(id);
    const set = (id, v) => { if (typeof v === 'boolean') $(id).checked = v; else $(id).value = v; $(id).dispatchEvent(new win.Event('change')); };
    const until = async (ok) => { for (let i = 0; i < 1200 && !ok(); i++) await sleep(50); };
    let saved = null;
    const origClick = win.HTMLAnchorElement.prototype.click;
    win.HTMLAnchorElement.prototype.click = function click() { saved = this.download; };
    try {
      if (!$('reelsDialog').open) $('reelsOpen').click();
      set('reelsKind', 'motion');
      set('motionVoice', false);
      $('motionWrite').click();
      await until(() => !$('motionMakeBox').hidden || !$('motionError').hidden);
      const scenes = doc.querySelectorAll('.motion-scene').length;
      const make = $('motionMake').textContent.replace(/약 [\d,]+원/, '약 N원');
      $('motionMake').click();
      await until(() => $('motionMake').textContent.includes('완료') || !$('motionError').hidden);
      await sleep(300);
      const labels = [...doc.querySelectorAll('.motion-image span')].map((e) => e.textContent).join(',');
      $('reelsRun').click();
      await until(() => saved || !$('reelsError').hidden);
      if (!saved) return `FAIL: ${$('reelsError').textContent || $('motionError').textContent || '시간 초과'}`;
      // 대본을 고침 (뒤의 ZIP 검사에서 원본과 최종본이 따로 남는지 봄)
      const ta = doc.querySelector('.motion-scene textarea');
      ta.value = '사람이 고친 대사';
      ta.dispatchEvent(new win.Event('change'));
      return `장면=${scenes} ${make} → ${labels} | ${saved.replace(/\d{8}/, 'YYYYMMDD')}`;
    } finally {
      win.HTMLAnchorElement.prototype.click = origClick;
      set('reelsKind', 'cards');
      if ($('reelsDialog').open) $('reelsDialog').close();
    }
  }],
  ['CTA 로고 넣기·빼기', async (win, doc) => {
    const card = doc.querySelector('[data-id="cta"]');
    const others = [...doc.querySelectorAll('.logo-row')].filter((r) => !r.hidden).length;
    const before = card.querySelector('canvas').toDataURL();
    const dt = new win.DataTransfer();
    dt.items.add(await testPng(win, 900, 500, '#1565c0'));
    const inp = card.querySelector('[data-act="logo"] input');
    inp.files = dt.files;
    inp.dispatchEvent(new win.Event('change'));
    await settle(win, 600);
    const saved = win.localStorage.getItem('cardnews.logo') ?? '';
    const img = new win.Image();
    img.src = saved;
    await img.decode();
    const c = doc.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    const corner = x.getImageData(2, 2, 1, 1).data[3];
    const center = x.getImageData(img.width / 2, img.height / 2, 1, 1).data[3];
    const drawn = card.querySelector('canvas').toDataURL() !== before;
    card.querySelector('[data-act="logo-clear"]').click();
    await settle(win, 300);
    const cleared = !win.localStorage.getItem('cardnews.logo') && card.querySelector('[data-act="logo-clear"]').hidden;
    return `rows=${others} size=${img.width}x${img.height} 모서리투명=${corner === 0} 가운데=${center} 카드반영=${drawn} 빼기=${cleared}`;
  }],
  ['되돌리기·다시 하기', async (win, doc) => {
    const undoBtn = doc.getElementById('undoBtn');
    const redoBtn = doc.getElementById('redoBtn');
    const bodies = () => [...doc.querySelectorAll('#slides > .slide-card[data-id^="body-"]')];
    await settle(win, 1300);
    const id = bodies()[0].dataset.id;
    const credit = () => doc.querySelector(`[data-id="${id}"] .credit-input`).value;
    const before = credit();
    const inp = doc.querySelector(`[data-id="${id}"] .credit-input`);
    inp.value = '되돌리기 테스트';
    inp.dispatchEvent(new win.Event('input'));
    await settle(win, 1300);
    const n0 = bodies().length;
    bodies().at(-1).querySelector('[data-act="remove"]').click();
    await settle(win, 1300);
    const n1 = bodies().length;
    undoBtn.click();
    await settle(win, 300);
    const n2 = bodies().length;
    undoBtn.click();
    await settle(win, 300);
    const back = credit() === before;
    redoBtn.click();
    await settle(win, 300);
    return `장 ${n0}→${n1}→${n2} 출처되돌림=${back} 다시=${credit()} redo남음=${!redoBtn.disabled}`;
  }],
  ['스티커 붙이기·이동·크기·삭제', async (win, doc) => {
    const card = [...doc.querySelectorAll('#slides > .slide-card[data-id^="body-"]')][0];
    const canvas = card.querySelector('canvas');
    const before = canvas.toDataURL();
    const dt = new win.DataTransfer();
    dt.items.add(await testPng(win, 400, 300, '#c62828'));
    const inp = card.querySelector('[data-act="sticker"] input');
    inp.files = dt.files;
    inp.dispatchEvent(new win.Event('change'));
    await settle(win, 600);
    const box = card.querySelector('.sticker-box');
    const shown = !box.hidden;
    const drawn = canvas.toDataURL() !== before;
    const ptr = (el, type, x, y) => el.dispatchEvent(new win.PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', button: 0, clientX: x, clientY: y,
    }));
    const r0 = box.getBoundingClientRect();
    const cx = r0.left + r0.width / 2;
    const cy = r0.top + r0.height / 2;
    ptr(box, 'pointerdown', cx, cy);
    ptr(win, 'pointermove', cx + 30, cy + 20);
    ptr(win, 'pointerup', cx + 30, cy + 20);
    await settle(win, 200);
    const r1 = box.getBoundingClientRect();
    const movedOk = Math.round(r1.left - r0.left) === 30 && Math.round(r1.top - r0.top) === 20;
    const handle = box.querySelector('.sticker-handle').getBoundingClientRect();
    const hx = handle.left + handle.width / 2;
    const hy = handle.top + handle.height / 2;
    ptr(box.querySelector('.sticker-handle'), 'pointerdown', hx, hy);
    ptr(win, 'pointermove', hx + (hx - (r1.left + r1.width / 2)), hy + (hy - (r1.top + r1.height / 2)));
    ptr(win, 'pointerup', 0, 0);
    await settle(win, 200);
    const r2 = box.getBoundingClientRect();
    const bigger = r2.width > r1.width * 1.8;
    await settle(win, 1300);
    box.querySelector('.sticker-del').click();
    await settle(win, 300);
    const removed = box.hidden && canvas.toDataURL() === before;
    await settle(win, 1300);
    doc.getElementById('undoBtn').click();
    await settle(win, 300);
    const undone = canvas.toDataURL() !== before;
    return `붙음=${shown && drawn} 이동=${movedOk} 커짐=${bigger} 삭제=${removed} 되돌리기=${undone}`;
  }],
  ['릴스 음성 (가짜 응답)', async (win, doc) => {
    // 가짜 Realtime 서버: 대본을 그대로 읽은 것처럼 1초짜리 소리 + 읽은 문장을 돌려줌
    const OrigWS = win.WebSocket;
    const sockets = [];
    win.WebSocket = class {
      constructor(url, protocols) {
        sockets.push({ url, protocols });
        setTimeout(() => this.onmessage?.({ data: JSON.stringify({ type: 'session.created' }) }), 5);
      }
      send(raw) {
        const msg = JSON.parse(raw);
        if (msg.type === 'conversation.item.create') this.text = msg.item.content[0].text.replace(/^\[대본\]\s*/, '');
        if (msg.type !== 'response.create') return;
        const pcm = new Int16Array(24000);
        for (let i = 0; i < pcm.length; i++) pcm[i] = Math.round(Math.sin(i / 10) * 8000);
        let bin = '';
        const bytes = new Uint8Array(pcm.buffer);
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        const emit = (o) => this.onmessage?.({ data: JSON.stringify(o) });
        setTimeout(() => {
          emit({ type: 'response.output_audio.delta', delta: win.btoa(bin) });
          emit({ type: 'response.output_audio_transcript.done', transcript: this.text });
          emit({ type: 'response.done', response: { status: 'completed', usage: { input_tokens: 200, output_tokens: 600, output_token_details: { audio_tokens: 550, text_tokens: 50 } } } });
        }, 5);
      }
      close() {}
    };
    let saved = null;
    const origClick = win.HTMLAnchorElement.prototype.click;
    const origCreate = win.URL.createObjectURL;
    const blobs = new Map();
    win.URL.createObjectURL = (b) => { const u = origCreate.call(win.URL, b); blobs.set(u, b); return u; };
    win.HTMLAnchorElement.prototype.click = function click() { saved = { name: this.download, blob: blobs.get(this.href) }; };
    try {
      doc.getElementById('reelsOpen').click();
      doc.getElementById('reelsDuration').value = '2';
      doc.getElementById('reelsDuration').dispatchEvent(new win.Event('change'));
      const vbox = doc.getElementById('reelsVoice');
      vbox.checked = true;
      vbox.dispatchEvent(new win.Event('change'));
      const rows = doc.querySelectorAll('.voice-row').length;
      const make = doc.getElementById('voiceMake');
      const before = make.textContent.replace(/약 [\d,]+원/, '약 N원');
      make.click();
      for (let i = 0; i < 200 && make.textContent !== '음성 준비 완료'; i++) await sleep(50);
      const ready = doc.querySelectorAll('.voice-status.ready').length;
      doc.getElementById('reelsRun').click();
      for (let i = 0; i < 1600 && !saved && doc.getElementById('reelsError').hidden; i++) await sleep(50);
      if (!saved) return `FAIL: ${doc.getElementById('reelsError').textContent || '시간 초과'}`;
      const buf = new Uint8Array(await saved.blob.arrayBuffer());
      let hasAac = false;
      for (let i = 0; i < buf.length - 4 && !hasAac; i++) {
        if (buf[i] === 0x6d && buf[i + 1] === 0x70 && buf[i + 2] === 0x34 && buf[i + 3] === 0x61) hasAac = true;
      }
      const auth = sockets[0]?.protocols?.[1] ?? '';
      return `rows=${rows} ${before} → ready=${ready} ws=${sockets.length} auth=${auth} aac=${hasAac}`;
    } finally {
      vboxOff(doc, win);
      win.WebSocket = OrigWS;
      win.HTMLAnchorElement.prototype.click = origClick;
      win.URL.createObjectURL = origCreate;
      if (doc.getElementById('reelsDialog').open) doc.getElementById('reelsDialog').close();
    }
  }],
  ['자동 제작도 원문·기초본 기록 (가짜 응답)', async (win) => {
    const { autoJob, appState, storage } = await loadHook(win);
    const base = JSON.parse(JSON.stringify(appState.draftData()));
    const job = { id: 'selftestorigin', attempt: 1, createdAt: 1, status: 'queued', name: '검사', source: '자동 제작 검사용 원문입니다. '.repeat(5), count: 'auto', tone: 'default', modern: null, needsReview: true, base: { ...base, origin: null, coverLayout: 'classic' } };
    await autoJob.startJob(job, 'sk-selftest-dummy', () => {});
    await storage.deleteJob(job.id);
    const o = job.draft?.origin;
    return `${job.status}${job.error} 경로=${o?.route} 원문=${o?.source === job.source} 기초본같음=${o?.result.title === job.draft?.title && o?.result.slides.length === job.draft?.bodies.length}`;
  }],
  ['ZIP 다운로드', async (win, doc) => {
    let saved = null;
    const { appState } = await loadHook(win);
    const title = appState.state.title;
    appState.state.title = '기록 검사 제목'; // 사람이 고친 최종본 흉내
    const origClick = win.HTMLAnchorElement.prototype.click;
    const origCreate = win.URL.createObjectURL;
    const blobs = new Map();
    win.URL.createObjectURL = (b) => { const u = origCreate.call(win.URL, b); blobs.set(u, b); return u; };
    win.HTMLAnchorElement.prototype.click = function click() { saved = { name: this.download, blob: blobs.get(this.href) }; };
    doc.getElementById('downloadZip').click();
    for (let i = 0; i < 100 && !saved; i++) await sleep(50);
    win.HTMLAnchorElement.prototype.click = origClick;
    win.URL.createObjectURL = origCreate;
    appState.state.title = title;
    if (!saved) return 'FAIL: 다운로드 없음';
    const zip = await win.JSZip.loadAsync(saved.blob);
    const files = Object.keys(zip.files).sort();
    const setName = files.find((f) => f.endsWith('.cardset'));
    if (!setName) return 'FAIL: 세트 파일 없음';
    const inner = await win.JSZip.loadAsync(await zip.file(setName).async('arraybuffer'));
    const json = await inner.file('set.json').async('string');
    const { set, media } = JSON.parse(json);
    const whole = Object.keys(media).every((id) => inner.file(`media/${id}`));
    // 원문·AI 기초본·최종본이 따로 남아 있는지 (제목을 고친 뒤 받음)
    const { origin } = set.work.draft;
    const kept = origin?.source.startsWith('검사용 원문') && origin.result.slides.length > 0 && origin.result.title !== '기록 검사 제목' && set.work.draft.title === '기록 검사 제목';
    const m = set.work.motion;
    const said = (x) => x?.scenes[0].say.join(' ');
    const reel = said(m?.script) === '사람이 고친 대사' && Boolean(said(m?.origin?.script)) && said(m.origin.script) !== '사람이 고친 대사';
    return `${saved.name.endsWith('.zip')} files=${files.length} caption=${files.includes('caption.txt')} 세트=${set.count}장 그림${whole} 키없음=${!/apiKey|sk-/.test(json)} 원문기초본=${Boolean(kept)} 버전=${/^\d{14}$/.test(origin?.app)} 릴스대본=${reel}`;
  }],
  ['작업 보관·세트 보관함 (새로고침 포함, 마지막)', async (win) => {
    let doc = win.document;
    const firstBody = () => [...doc.querySelectorAll('#slides > .slide-card[data-id^="body-"]')][0];
    const dt = new win.DataTransfer();
    dt.items.add(await testPng(win, 600, 400, '#6a1b9a'));
    const inp = firstBody().querySelector('[data-act="upload"] input');
    inp.files = dt.files;
    inp.dispatchEvent(new win.Event('change'));
    await settle(win, 2600); // 자동 보관(1.5초) 기다림
    win.location.reload();
    await new Promise((r) => { frame.onload = r; });
    doc = win.document;
    for (let i = 0; i < 100 && !doc.querySelector('.slide-card canvas'); i++) await sleep(50);
    await settle(win, 1500);
    win.confirm = () => true;
    win.prompt = () => '테스트 세트';
    const kept = !firstBody().querySelector('[data-act="clear"]').hidden;
    doc.getElementById('libraryOpen').click();
    await settle(win, 400);
    doc.getElementById('librarySave').click();
    for (let i = 0; i < 60 && !doc.querySelectorAll('.set-item').length; i++) await sleep(50);
    const n1 = doc.querySelectorAll('.set-item').length;
    const cur = doc.getElementById('libraryCurrent').textContent;
    doc.querySelector('.set-item [data-act="copy"]').click();
    for (let i = 0; i < 60 && doc.querySelectorAll('.set-item').length < 2; i++) await sleep(50);
    const n2 = doc.querySelectorAll('.set-item').length;
    doc.querySelectorAll('.set-item')[0].querySelector('[data-act="delete"]').click();
    for (let i = 0; i < 60 && doc.querySelectorAll('.set-item').length > 1; i++) await sleep(50);
    const n3 = doc.querySelectorAll('.set-item').length;
    // 파일로 내보내기 → 파일 가져오기 (다른 브라우저로 옮기기)
    let saved = null;
    const origClick = win.HTMLAnchorElement.prototype.click;
    win.HTMLAnchorElement.prototype.click = function () { saved = { name: this.download, href: this.href }; };
    doc.querySelector('.set-item [data-act="export"]').click();
    for (let i = 0; i < 100 && !saved; i++) await sleep(50);
    win.HTMLAnchorElement.prototype.click = origClick;
    if (!saved) return 'FAIL: 내보내기 없음';
    const blob = await (await win.fetch(saved.href)).blob();
    const zip = await win.JSZip.loadAsync(blob);
    const media = Object.keys(zip.files).filter((f) => f.startsWith('media/')).length;
    const dt2 = new win.DataTransfer();
    dt2.items.add(new win.File([blob], saved.name));
    const imp = doc.getElementById('libraryImport');
    imp.files = dt2.files;
    imp.dispatchEvent(new win.Event('change'));
    for (let i = 0; i < 100 && doc.querySelectorAll('.set-item').length < 2; i++) await sleep(50);
    const names = [...doc.querySelectorAll('.set-item b')].map((b) => b.textContent);
    // 가져온 세트의 사진이 저장소에 있는지
    const idb = await new Promise((r) => { const q = win.indexedDB.open('cardnews-selftest'); q.onsuccess = () => r(q.result); });
    const read = (st, k) => new Promise((r) => { const q = idb.transaction(st).objectStore(st)[k === undefined ? 'getAll' : 'get'](k); q.onsuccess = () => r(q.result); });
    const got = (await read('sets')).find((x) => x.name.endsWith('(가져옴)'));
    // ZIP 다운로드 → 그 ZIP을 그대로 가져오기
    let zipped = null;
    win.HTMLAnchorElement.prototype.click = function () { zipped = { name: this.download, href: this.href }; };
    doc.getElementById('downloadZip').click();
    for (let i = 0; i < 200 && !zipped; i++) await sleep(50);
    win.HTMLAnchorElement.prototype.click = origClick;
    if (!zipped) return 'FAIL: ZIP 없음';
    const dt3 = new win.DataTransfer();
    dt3.items.add(new win.File([await (await win.fetch(zipped.href)).blob()], zipped.name));
    imp.files = dt3.files;
    imp.dispatchEvent(new win.Event('change'));
    for (let i = 0; i < 100 && doc.querySelectorAll('.set-item').length < 3; i++) await sleep(50);
    await settle(win, 400);
    const got2 = (await read('sets')).find((x) => x.name.endsWith('(가져옴 2)'));
    const photo2 = got2 ? Boolean(await read('blobs', got2.work.bodies[0].image)) : false;
    const sized = [...doc.querySelectorAll('.set-item .set-info span')].every((x) => /약 [\d.]+MB$/.test(x.textContent));
    const photo = got ? Boolean(await read('blobs', got.work.bodies[0].image)) : false;
    idb.close();
    doc.getElementById('libraryDialog').close();
    return `새로고침후사진=${kept} 저장=${n1} ${cur} 복제=${n2} 삭제후=${n3} 파일=${saved.name.endsWith('.cardset')} 그림${media > 0} 가져옴=${names.length} 사진=${photo} ZIP가져옴=${photo2} 용량표시=${sized} 원문기록=${Boolean(got2?.work.draft.origin?.source)} 대본기록=${Boolean(got2?.work.motion?.origin?.script)}`;
  }],
  ['콜라주 썸네일·다시 섞기', async (win, doc) => {
    const card = doc.querySelector('[data-id="cover"]');
    const canvas = card.querySelector('canvas');
    const sel = card.querySelector('.layout-select');
    const btn = card.querySelector('[data-act="shuffle"]');
    const before = sel.value;
    const pick = async (v) => { sel.value = v; sel.dispatchEvent(new win.Event('change')); await settle(win, 500); };
    const grab = () => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    // 그래픽카드 오차(1~2단계)는 빼고 뚜렷하게 달라진 점만 셈
    const far = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 24) n += 1; return n > 500; };
    const hidden = btn.hidden;
    await pick('collage');
    await settle(win, 1500); // 조각 글꼴 내려받기
    const first = grab();
    btn.click();
    await settle(win, 500);
    const mixed = grab();
    await pick('box');
    await pick('collage');
    const again = grab();
    const shown = !btn.hidden;
    await pick(before);
    return `버튼=${hidden && shown && btn.hidden} 섞임=${far(first, mixed)} 유지=${!far(mixed, again)}`;
  }],
  ['타이포 손글씨 뺌 (이전 카드는 유지)', async (win, doc) => {
    await loadHook(win);
    const L = win.__hook.lettering;
    const menu = [...doc.querySelectorAll('[data-id="cover"] .typo-style option')].filter((o) => !o.hidden).map((o) => o.textContent.replace(/ \(.*/, '')).join('/');
    const old = L.normalizeTypo({ style: 'pen', title: '예전 제목', made: 'pen|#B01010' });
    const fresh = L.normalizeTypo({ style: 'pen' });
    const again = L.dropRetired(old);
    mockOpenAI(win);
    await L.planLettering({ apiKey: 'sk-selftest-dummy', title: '예전 제목', typo: old }).catch(() => {});
    const body = win.__bodies.at(-1) ?? '';
    return `${menu} 이전=${old.style} 새로=${fresh.style} 다시=${again.style} 요청=${body.includes('cover_lettering')} 손글씨후보=${body.includes('pen =')}`;
  }],
  ['타이포그래피 썸네일·글자 옮기기', async (win, doc) => {
    const card = doc.querySelector('[data-id="cover"]');
    const canvas = card.querySelector('canvas');
    const sel = card.querySelector('.layout-select');
    const row = card.querySelector('.typo-row');
    const before = sel.value;
    const pick = async (v) => { sel.value = v; sel.dispatchEvent(new win.Event('change')); await settle(win, 600); };
    const hidden = row.hidden;
    await pick('typo');
    const shown = !row.hidden;
    const label = row.querySelector('[data-act="letter"]').textContent;
    // 초록 배경에 글자 대신 네모 둘 → 배경 지우기
    const g = doc.createElement('canvas');
    g.width = 300; g.height = 150;
    const x = g.getContext('2d');
    x.fillStyle = '#00ff00'; x.fillRect(0, 0, 300, 150);
    x.fillStyle = '#ffffff'; x.fillRect(30, 40, 240, 70);
    await loadHook(win);
    const L = win.__hook.lettering;
    const cut = L.cutLettering(g);
    const img = new win.Image();
    img.src = cut;
    await img.decode();
    const S = win.__hook.appState;
    S.state.cover.lettering = img;
    S.state.cover.typo = L.normalizeTypo({ style: 'puffy', title: S.state.title });
    sel.dispatchEvent(new win.Event('change'));
    await settle(win, 600);
    const r = canvas.getBoundingClientRect();
    const k = r.width / canvas.width;
    const ev = (t, px, py) => canvas.dispatchEvent(new win.PointerEvent(t, {
      clientX: r.left + px * k, clientY: r.top + py * k, pointerId: 7, pointerType: 'mouse', bubbles: true, button: 0, buttons: t === 'pointerup' ? 0 : 1,
    }));
    const mid = canvas.width / 2;
    const top = canvas.height * 0.15;
    ev('pointerdown', mid, top);
    for (let i = 1; i <= 4; i++) ev('pointermove', mid, top + i * 30);
    ev('pointerup', mid, top + 120);
    await settle(win, 400);
    const dy = Math.round(S.state.cover.typo.dy * canvas.height);
    // 조각 칠하기: 글자 가운데를 누르면 고른 색, 다시 누르면 원래 색
    const paintBtn = row.querySelector('[data-act="paint"]');
    paintBtn.click();
    row.querySelector('.typo-paint-color').value = '#3366ff';
    await settle(win, 400);
    const midY = top + 120;
    const inkAt = () => [...canvas.getContext('2d').getImageData(mid, midY, 1, 1).data].slice(0, 3).join(',');
    const inks = [inkAt()];
    for (let i = 0; i < 2; i++) {
      ev('pointerdown', mid, midY);
      ev('pointerup', mid, midY);
      await settle(win, 400);
      inks.push(inkAt());
    }
    paintBtn.click();
    // 배경 어둡게 100% → 글자 밖은 검은 단색
    const darkBox = row.querySelector('.typo-shade [type="checkbox"]');
    const depth = row.querySelector('.typo-shade [type="range"]');
    darkBox.click();
    depth.value = 100;
    depth.dispatchEvent(new win.Event('input'));
    await settle(win, 400);
    const corner = [...canvas.getContext('2d').getImageData(3, 3, 1, 1).data].slice(0, 3).join(',');
    S.state.cover.lettering = null;
    S.state.cover.typo = L.normalizeTypo(null);
    await pick(before);
    return `메뉴=${hidden && shown && row.hidden} 버튼=${label} 오림=${img.naturalWidth}x${img.naturalHeight} 이동=${dy} 칠=${inks.join('/')} 어둡게=${corner}`;
  }],
  ['타이포 글자 배치 (나누기·옮기기·칠하기·되돌리기)', async (win, doc) => {
    const card = doc.querySelector('[data-id="cover"]');
    const canvas = card.querySelector('canvas');
    const row = card.querySelector('.typo-row');
    const q = (s) => row.querySelector(s);
    const sel = card.querySelector('.layout-select');
    const before = sel.value;
    const { lettering: L, appState: S } = await loadHook(win);
    // 네모로 그린 '가나 다라 / 마바': 글자마다 획 둘 (왼쪽 덩어리 + 오른쪽 기둥)
    const g = doc.createElement('canvas');
    g.width = 900; g.height = 500;
    const x = g.getContext('2d');
    x.fillStyle = '#00ff00'; x.fillRect(0, 0, 900, 500);
    x.fillStyle = '#ffffff';
    [[40, 40], [230, 40], [480, 40], [670, 40], [40, 260], [230, 260]].forEach(([a, b]) => { x.fillRect(a, b + 20, 90, 120); x.fillRect(a + 105, b, 50, 170); });
    const img = new win.Image();
    img.src = L.cutLettering(g);
    await img.decode();
    const title = S.state.title;
    S.state.title = '가나 다라\n마바';
    S.state.cover.lettering = img;
    S.state.cover.typo = L.normalizeTypo({ style: 'angular', title: S.state.title, lines: ['가나 다라', '마바'] });
    sel.value = 'typo';
    sel.dispatchEvent(new win.Event('change'));
    await settle(win, 600);
    q('[data-act="arrange"]').click();
    for (let i = 0; i < 60 && !S.state.cover.typo.split; i++) await sleep(50);
    await settle(win, 400);
    const typo = () => S.state.cover.typo;
    const runs = {};
    typo().split.map.split('.').forEach((r) => { const [k, n] = r.split(':').map((v) => parseInt(v, 36)); if (k) runs[k] = (runs[k] ?? 0) + n; });
    const even = Object.values(runs).every((n) => Math.abs(n / runs[1] - 1) < 0.1);
    // 카드 폭의 90% 에 맞춰 그려지므로 그림 좌표 → 화면 좌표
    const s = (canvas.width * 0.9) / img.naturalWidth;
    const left = canvas.width * 0.05;
    const topY = 60 * (canvas.width / 1080);
    const at = (px, py) => { const r = canvas.getBoundingClientRect(); const k = r.width / canvas.width; return { clientX: r.left + (left + (px - 40) * s) * k, clientY: r.top + (topY + (py - 40) * s) * k }; };
    const fire = (el, t, p) => el.dispatchEvent(new win.PointerEvent(t, { ...p, pointerId: 9, pointerType: 'mouse', bubbles: true, cancelable: true, button: 0, buttons: t === 'pointerup' ? 0 : 1 }));
    const drag = async (el, a, b) => { fire(el, 'pointerdown', a); fire(win, 'pointermove', b); fire(win, 'pointerup', b); await settle(win, 1200); };
    const say = () => typo().split.moves.map((m) => m.map((v) => (Math.round(v * 100) / 100).toString()).join(',')).join(' ');
    await drag(canvas, at(530, 120), at(530, 320)); // 낱말 '다라' 를 아래로
    const word = say();
    const box = card.querySelector('.letter-box');
    const mid = (el) => { const r = el.getBoundingClientRect(); return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; };
    const c = mid(box);
    const h = mid(box.querySelector('.sticker-handle'));
    await drag(box.querySelector('.sticker-handle'), h, { clientX: c.clientX + (h.clientX - c.clientX) * 0.8, clientY: c.clientY + (h.clientY - c.clientY) * 0.8 });
    const scaled = typo().split.moves[2][0].toFixed(2);
    const up = mid(box.querySelector('.sticker-rotate'));
    await drag(box.querySelector('.sticker-rotate'), up, { clientX: c.clientX + (c.clientY - up.clientY), clientY: c.clientY }); // 90도
    const turned = typo().split.moves[2][1].toFixed(2);
    doc.getElementById('undoBtn').click();
    await settle(win, 400);
    const undone = typo().split.moves[2][1].toFixed(2);
    // 조각 넘기기: '가' 의 기둥을 '나' 로
    q('[data-act="fix"]').click();
    await settle(win, 300);
    await drag(canvas, at(170, 120), at(275, 120));
    const given = {};
    typo().split.map.split('.').forEach((r) => { const [k, n] = r.split(':').map((v) => parseInt(v, 36)); given[k] = (given[k] ?? 0) + n; });
    q('[data-act="fix"]').click();
    // 옮긴 글자 칠하기
    q('[data-act="paint"]').click();
    q('.typo-paint-color').value = '#3366ff';
    await settle(win, 300);
    const [, , mx, my] = typo().split.moves[2];
    const z = typo().split.moves[2][0];
    const iw = img.naturalWidth;
    const spot = at(40 + mx * iw + (525 - 40) * z, 40 + my * iw + (120 - 40) * z);
    fire(canvas, 'pointerdown', spot);
    fire(canvas, 'pointerup', spot);
    await settle(win, 400);
    const r = canvas.getBoundingClientRect();
    const ink = [...canvas.getContext('2d').getImageData((spot.clientX - r.left) * (canvas.width / r.width), (spot.clientY - r.top) * (canvas.width / r.width), 1, 1).data].slice(0, 3).join(',');
    q('[data-act="paint"]').click();
    const kept = JSON.stringify(L.normalizeTypo(JSON.parse(JSON.stringify(typo()))).split) === JSON.stringify(typo().split);
    const bad = L.normalizeTypo({ split: { ...typo().split, map: '1:5' } }).split;
    q('[data-act="home"]').click();
    await settle(win, 300);
    const home = typo().split.moves.every((m) => m.join() === '1,0,0,0') && q('[data-act="home"]').hidden;
    S.state.title = title;
    S.state.cover.lettering = null;
    S.state.cover.typo = L.normalizeTypo(null);
    sel.value = before;
    sel.dispatchEvent(new win.Event('change'));
    await settle(win, 600);
    return `글자=${Object.keys(runs).length} 고름=${even} 낱말=${word} 크기=${scaled} 회전=${turned}→${undone} 넘김=${given[2] > given[1] * 1.5} 칠=${ink} 저장=${kept}/${bad} 처음=${home} 형식=${before}→${S.state.cover.layout}`;
  }],
  ['큐레이션 (가짜 응답)', async (win, doc) => {
    const v = new URL(doc.querySelector('script[type="module"]').src).search;
    const { resolveKind } = await import(`../js/notice.js${v}`);
    const { appState, autoJob } = await loadHook(win);
    const { state } = appState; mockOpenAI(win); state.apiKey = 'sk-selftest-dummy'; // 앞 검사에서 앱을 새로 띄웠으므로 다시
    const guess = [
      CURATION_TEXT,
      '주말에 가기 좋은 동네책방 모음\n『가 책방』 골목 안쪽\n• 나 책방: 옥상이 있다\n• 다 책방: 밤까지 연다\n• 라 책방: 고양이가 산다',
      '추천 도서 증정 행사\n일시: 1월 5일 오후 3시\n장소: 1층 로비\n대상: 누구나\n신청: 선착순 20명',
      '1. 왕은 배를 띄웠다.\n2. 배는 돌아오지 않았다.\n3. 사람들은 기다렸다.',
      '# 추천 영화 3편\n## 01. 《가》(1991)\n글\n## 02. 《나》(1999)\n글\n## 03. 《다》(2004)\n글',
      '올해 읽은 책 중 다섯 권을 골라봤습니다.\n먼저 《가》인데요. 다음은 《나》라는 책입니다. 《다》는 소설이에요.',
      '그는 《가》로 알려졌다. 《나》와 《다》에서도 같은 질문을 던졌다.',
      '추천받은 글\n---\n**가** 이야기\n---\n**나** 이야기\n---\n**다** 이야기\n---\n끝',
      '이 책은 추천할 만한 책이 아니라는 말을 들었다. 그래도 그는 끝까지 읽었다.',
    ].map((t) => resolveKind('auto', t)).join(',');
    const layouts = () => [...doc.querySelectorAll('.slide-card .layout-select')].filter((x) => !x.hidden).map((x) => x.value).join(',');
    const compose = async (kind) => {
      doc.getElementById('composeOpen').click();
      doc.getElementById('composeModern').checked = false;
      doc.getElementById('composeModern').dispatchEvent(new win.Event('change'));
      doc.getElementById('composeSource').value = CURATION_TEXT;
      doc.getElementById('composeKind').value = kind;
      doc.getElementById('composeSource').dispatchEvent(new win.Event('input'));
      const hint = doc.getElementById('composeLength').textContent;
      doc.getElementById('composeRun').click();
      for (let i = 0; i < 100 && doc.getElementById('composeDialog').open; i++) await sleep(50);
      await settle(win, 500);
      return `${hint} → ${layouts()}`;
    };
    const auto = await compose('auto');
    const third = doc.querySelector(`[data-id="${state.bodies[2].id}"] .msg`);
    const blank = `${doc.body.textContent.includes('이유를 비워 뒀어요: 셋째 책.')}/${!third.hidden && third.textContent.startsWith('추천 이유가 비어')}`;
    const facts = [...doc.querySelectorAll('.fact-row')].filter((r) => !r.hidden).length;
    const picked = await compose('curation');
    const shown = [...doc.querySelector('[data-id="' + state.bodies[0].id + '"] .layout-select').options].filter((o) => !o.hidden && o.value.startsWith('cur')).map((o) => o.value).join('/');
    doc.getElementById('composeKind').value = 'auto';
    // 한 장에서 바꾸면 항목 장 모두
    const first = doc.querySelector(`[data-id="${state.bodies[0].id}"]`);
    const sel = first.querySelector('.layout-select');
    sel.value = 'curB';
    sel.dispatchEvent(new win.Event('change'));
    await settle(win, 400);
    const all = layouts();
    // 사진: 넣기 전후 그림이 달라지고, AI 그림 버튼은 없음
    const cv = first.querySelector('canvas');
    const before = await hashCanvas(cv);
    const dt = new win.DataTransfer();
    dt.items.add(await testPng(win, 400, 600, '#2e7d32'));
    const file = first.querySelector('[data-act="upload"] input');
    file.files = dt.files;
    file.dispatchEvent(new win.Event('change'));
    await settle(win, 700);
    const photo = before !== await hashCanvas(cv) && !first.querySelector('.item-fit').hidden && !first.querySelector('.zoom-row').hidden;
    const ai = appState.slides().filter((s) => appState.drawsImage(s)).length;
    // 이름을 고치면 정리 장도 같이 바뀜
    const list = doc.querySelector(`[data-id="${state.bodies.at(-1).id}"] canvas`);
    const listBefore = await hashCanvas(list);
    const ed = await startEditing(win, first);
    const field = ed.value;
    ed.value = '새 이름';
    ed.dispatchEvent(new win.Event('input'));
    await settle(win, 400);
    ed.dispatchEvent(new win.Event('blur'));
    await settle(win, 300);
    const synced = listBefore !== await hashCanvas(list);
    const saved = appState.draftData().bodies.map((b) => `${b.layout}:${b.item?.name ?? ''}`).join('|');
    // 저장한 글을 다시 읽어도 이름·정보·모양이 그대로
    const kept = appState.draftData().bodies.map((b) => JSON.stringify([b.layout, b.item])).join();
    appState.loadDraft();
    const restored = kept === appState.draftData().bodies.map((b) => JSON.stringify([b.layout, b.item])).join();
    doc.querySelector('.add-slide').click();
    await settle(win, 400);
    const added = layouts();
    const base = JSON.parse(JSON.stringify(appState.draftData()));
    const job = { id: 'selftestcur', attempt: 1, createdAt: 1, status: 'queued', name: '검사', source: CURATION_TEXT, count: 'auto', tone: 'default', modern: null, needsReview: true, base: { ...base, origin: null, coverLayout: 'classic' } };
    await autoJob.startJob(job, 'sk-selftest-dummy', () => {});
    const made = job.draft ? `${job.draft.bodies.map((b) => `${b.layout}:${b.item.name}`).join('|')} 그림요청=${job.requests.map((r) => r.key).join()}` : job.error;
    return `${guess} 고를수있는것=${shown} || ${auto} 확인필요=${facts} 빈이유안내=${blank} || ${picked} || 모두=${all} 사진=${photo} AI그림=${ai} 편집칸=${field} 정리장연동=${synced} || ${saved} 복원=${restored} || 추가=${added} || 자동제작 ${made}`;
  }],
  ['사진 찾기·붙여넣기 (가짜 응답)', async (win, doc) => {
    const $ = (id) => doc.getElementById(id);
    const { appState } = await loadHook(win);
    const slot = appState.state.bodies[0];
    slot.layout = 'basic';
    slot.text = '검사용 본문';
    const card = doc.querySelector(`[data-id="${slot.id}"]`);
    const until = async (ok) => { for (let i = 0; i < 200 && !ok(); i++) await sleep(50); await settle(win, 300); };
    const paste = async (target, text) => {
      const d = new win.DataTransfer();
      d.items.add(await testPng(win, 300, 200, '#1565c0'));
      if (text) d.setData('text/plain', text);
      const e = new win.ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true });
      target.dispatchEvent(e);
      await settle(win, 500);
      return e.defaultPrevented;
    };
    const got = () => `${slot.image?.naturalWidth ?? '없음'}/${slot.credit || '출처없음'}/${slot.creditMark !== false}`;
    card.querySelector('[data-act="find"]').click();
    $('photoWeb').click();
    $('photoRun').click();
    await until(() => !$('photoRun').disabled);
    const sent = win.__bodies.at(-1);
    const items = [...doc.querySelectorAll('.photo-item')];
    const list = `${items.length}장 ${items[0]?.textContent} 태그그대로=${items[0]?.title === '<b>굵게</b>'} 검색어=${$('photoQuery').value} 내용전달=${sent.includes('검사용 본문')} 저장안함=${sent.includes('"store":false')}`;
    items[0].click();
    await until(() => !$('photoDialog').open);
    const direct = got();
    // 다시 열면 비용 없이 지난 결과, 막힌 사진은 복사 안내 → 붙여넣기
    const calls = win.__calls.length;
    card.querySelector('[data-act="find"]').click();
    doc.querySelectorAll('.photo-item')[1].click();
    await until(() => !$('photoCopy').hidden);
    const again = win.__calls.length === calls;
    await paste(doc.body);
    const pasted = `${got()} 닫힘=${!$('photoDialog').open}`;
    // 사진을 빼면 자동 출처도 빠지고, 직접 적은 출처는 남음
    card.querySelector('[data-act="clear"]').click();
    await settle(win, 200);
    const cleared = got();
    slot.credit = '김영사';
    card.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true }));
    const onCard = await paste(doc.body);
    const typed = await paste($('composeSource'), '글');
    const own = got();
    card.querySelector('[data-act="clear"]').click();
    await settle(win, 200);
    return `${list} || 바로=${direct} || 재사용=${again} 붙여넣기=${pasted} || 빼기=${cleared} || 카드에=${onCard} ${own} 글칸은그대로=${!typed} 빼도남음=${slot.credit}`;
  }],
];

// ── 화면 스타일 지문: 상태별로 모든 요소의 실제 적용 스타일을 모아 해시 (CSS 정리 전후 비교용) ──
const STYLE_PROPS = [
  'display', 'position', 'top', 'left', 'right', 'bottom', 'width', 'height', 'margin', 'padding',
  'color', 'background-color', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius',
  'font-size', 'font-weight', 'line-height', 'gap', 'grid-template-columns', 'flex', 'box-shadow',
  'opacity', 'overflow', 'z-index', 'text-align', 'cursor', 'outline', 'visibility', 'align-items', 'justify-content',
];

async function styleHash(win) {
  const doc = win.document;
  const rows = [];
  for (const el of doc.body.querySelectorAll('*')) {
    const cs = win.getComputedStyle(el);
    const r = el.getBoundingClientRect();
    rows.push(`${el.tagName}.${el.className?.baseVal ?? el.className}|${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)}|${STYLE_PROPS.map((p) => cs.getPropertyValue(p)).join(';')}`);
  }
  (window.__styleRows ??= []).push(rows);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rows.join('\n')));
  return [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function styleStates(win) {
  const doc = win.document;
  const out = {};
  win.scrollTo(0, 0);
  await settle(win, 200);
  out.default = await styleHash(win);
  doc.getElementById('settingsToggle').click();
  await settle(win, 200);
  out.settings = await styleHash(win);
  doc.getElementById('settingsToggle').click();
  await settle(win, 200);
  const card = doc.querySelector('[data-id="body-1"]');
  const ed = await startEditing(win, card);
  win.scrollTo(0, 0);
  await settle(win, 200);
  out.editing = ed.hidden ? 'not-editing' : await styleHash(win);
  ed.dispatchEvent(new win.Event('blur'));
  card.classList.remove('editing');
  ed.hidden = true;
  await settle(win, 200);
  doc.getElementById('composeOpen').click();
  await settle(win, 200);
  out.composeDialog = await styleHash(win);
  doc.getElementById('composeClose').click();
  frame.style.width = '375px';
  frame.style.height = '812px';
  await settle(win, 500);
  win.scrollTo(0, 0);
  await settle(win, 200);
  out.mobile = await styleHash(win);
  doc.getElementById('settingsToggle').click();
  await settle(win, 200);
  out.mobileSettings = await styleHash(win);
  doc.getElementById('settingsToggle').click();
  frame.style.width = '';
  frame.style.height = '';
  await settle(win, 500);
  return out;
}

// 결과 문자열에서 매번 바뀌는 값(날짜·시간 등)은 비교에서 제외
const normalize = (s) => String(s).replace(/\d{8}/g, 'YYYYMMDD');

async function run() {
  const result = { hashes: {}, checks: {}, styles: {} };
  try {
    for (const [name, state] of Object.entries(SCENARIOS)) {
      const win = await openApp(state);
      result.hashes[name] = await hashCards(win);
      log(`그림 ${name}: ${Object.keys(result.hashes[name]).length}장`);
      if (name === 'base') {
        result.styles = await styleStates(win);
        log(`스타일: ${JSON.stringify(result.styles)}`);
        resetTestDb();
        win.location.reload();
        await new Promise((r) => { frame.onload = r; });
        for (let i = 0; i < 100 && !win.document.querySelector('.slide-card canvas'); i++) await sleep(50);
        await settle(win, 1500);
        if (!win.document.getElementById('settingsDrawer').hidden) win.document.getElementById('settingsToggle').click();
        win.confirm = () => true;
        for (const [label, fn] of CHECKS) {
          let out;
          try { out = await fn(win, win.document); } catch (e) { out = `FAIL: ${e.message}`; }
          result.checks[label] = normalize(out);
          log(`· ${label}: ${out}`);
        }
      }
    }
  } finally {
    restoreStorage();
    frame.src = 'about:blank';
  }

  const summary = document.getElementById('summary');
  if (RECORD) {
    window.__result = result;
    summary.textContent = '기록 완료: window.__result 를 tests/golden.json 으로 저장';
    return;
  }
  const golden = await (await fetch(`golden.json?t=${Date.now()}`)).json();
  const diffs = [];
  for (const [sc, cards] of Object.entries(golden.hashes)) {
    for (const [id, h] of Object.entries(cards)) {
      if (result.hashes[sc]?.[id] !== h) diffs.push(`그림 ${sc}/${id}: ${h} → ${result.hashes[sc]?.[id]}`);
    }
  }
  for (const [k, v] of Object.entries(golden.checks)) {
    if (result.checks[k] !== v) diffs.push(`기능 ${k}: "${v}" → "${result.checks[k]}"`);
  }
  for (const [k, v] of Object.entries(golden.styles ?? {})) {
    if (result.styles[k] !== v) diffs.push(`스타일 ${k}: ${v} → ${result.styles[k]}`);
  }
  const total = Object.values(golden.hashes).reduce((n, c) => n + Object.keys(c).length, 0)
    + Object.keys(golden.checks).length + Object.keys(golden.styles ?? {}).length;
  window.__result = result;
  window.__diffs = diffs;
  summary.textContent = diffs.length ? `실패 ${diffs.length} / ${total}` : `통과 ${total} / ${total}`;
  summary.className = diffs.length ? 'fail' : 'pass';
  diffs.forEach((d) => log(`✗ ${d}`));
}

run();
