// 모션그래픽 릴스 3단계: 장면표 + 조각 + 음성 → 시간표 → 프레임 그리기
//  - 조각은 1초에 12번만 움직여 손으로 찍은 스톱모션 느낌, 카메라와 장면 넘김은 부드럽게
//  - 자막은 음성이 그 덩어리를 읽는 순간 바뀌고, 조각은 정해 둔 덩어리에서 등장

import { seeded } from './collage.js?v=20261223101506';
import { fontStack } from './fonts.js?v=20261223101506';
import { contrastText } from './render.js?v=20261223101506';
import { charTimer, markOffsets, speechTimeline } from './voice-align.js?v=20261223101506';
import { PLACES, sceneText } from './motion-script.js?v=20261223101506';
import { AUDIO_RATE, H, mixTracks, W } from './reel-encode.js?v=20261223101506';

const STEP_FPS = 12;       // 조각이 움직이는 초당 횟수
const LEAD = 0.4;          // 장면이 열리고 읽기 시작까지(초)
const FIRST_LEAD = 0.15;   // 첫 장면은 바로 시작
const TAIL = 0.3;          // 다 읽고 넘어가기까지(초)
const END_TAIL = 1.4;      // 마지막 장면은 여운
const CUT = 0.42;          // 장면 넘김(초)
const ENTER = 0.5;         // 조각 등장(초)
const COUNT = 0.9;         // 숫자 올라가기(초)
const CHARS_PER_SEC = 7;   // 음성이 없을 때 읽는 속도
const GROUND = 1570;       // 조각이 서는 바닥 (아래 380px 은 인스타 캡션 자리라 조금만 걸침)
const STAGE_TOP = 690;     // 조각이 자막을 가리지 않는 위쪽 끝
const END_GROUND = 1400;   // 마지막 장면은 바닥을 올려 아래에 계정 이름
const CAPTION_Y = 450;     // 자막 가운데 높이
const INK = '#1D1D1F';
const PAPER = '#F3EDDF';
const QUEUE_GAP = 0.74;    // 같은 조각을 나란히 세울 때 간격 (폭 대비)
const MAX_UP = 2.3;        // 조각 그림을 이보다 더 키우지 않음 (흐려짐)
const ACTOR_SIZE = 0.88;   // 조각 전체 크기 배율
const TILT = 0.6;          // 기울기·흔들림 세기
const ZOOM = 0.04;         // 핵심 낱말에서 화면이 다가가는 정도
const MARK_TIME = 0.6;     // 형광펜 하나 칠하는 시간(초). 긴 낱말은 읽는 시간만큼
const MARK_EARLY = 0.12;   // 곡선이 천천히 출발하는 만큼 미리 시작 (지나가는 순간이 말과 맞게)

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const easeInOut = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
/** 형광펜 속도: 카드 넘김 릴스와 같은 곡선 (살짝 천천히 → 쉬익 → 부드럽게 멈춤) */
const easeMark = (p) => (p < 0.5 ? 16 * p ** 5 : 1 - (-2 * p + 2) ** 5 / 2);
const backOut = (p) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;
const bounceOut = (p) => {
  if (p < 0.55) return (p / 0.55) ** 2;
  if (p < 0.82) return 1 - 0.07 * (1 - ((p - 0.685) / 0.135) ** 2);
  return 1 - 0.02 * (1 - ((p - 0.91) / 0.09) ** 2);
};

/** 장면마다 시작·길이·자막과 조각이 나오는 시각. tracks[i] = { samples, rate } | null */
export function buildTimeline(script, tracks = []) {
  let start = 0;
  const scenes = script.scenes.map((scene, i) => {
    // 영상 첫 화면이 비지 않게 첫 조각은 처음부터 놓아 둠
    const s = i ? scene : { ...scene, actors: scene.actors.map((a, k) => (k ? a : { ...a, enter: 'none' })) };
    const v = tracks[i] ?? null;
    const text = sceneText(s);
    let says;
    let end;
    let charAt; // 글자 위치 → 장면 안의 시각
    const lead = i === 0 ? FIRST_LEAD : LEAD;
    const first = i === 0 ? 0 : LEAD - 0.1; // 영상 첫 순간부터 자막이 보이게
    if (v) {
      const at = charTimer(text, speechTimeline(v.samples, v.rate));
      charAt = (c) => lead + at(c);
      let prev = 0;
      says = markOffsets(text, s.say).map((o, k) => {
        prev = k === 0 ? first : Math.max(prev + 0.3, lead + at(o ?? 0) - 0.08);
        return prev;
      });
      end = lead + v.samples.length / v.rate;
    } else {
      let t = first;
      says = s.say.map((c) => { const now = t; t += Math.max(0.75, c.length / CHARS_PER_SEC); return now; });
      end = t;
      charAt = (c) => { // 음성이 없으면 덩어리 안에서 읽는 속도대로
        let from = 0;
        let k = 0;
        while (k < s.say.length - 1 && c > from + s.say[k].length) { from += s.say[k].length + 1; k += 1; }
        return says[k] + (c - from) / CHARS_PER_SEC;
      };
    }
    if (s.type === 'number') end = Math.max(end, says[numberBeat(s)] + COUNT + 0.5);
    const len = end + (i === script.scenes.length - 1 ? END_TAIL : TAIL);
    const out = { ...s, i, start, len, lead, says, mark: markTime(s, says, charAt, end), voice: v };
    start += len;
    return out;
  });
  return { scenes, total: start };
}

/** 핵심 낱말에 형광펜이 칠해지는 때: { k(덩어리), from, to }. 그 낱말을 읽는 동안 칠해짐 */
function markTime(s, says, charAt, end) {
  const k = s.emph ? s.say.findIndex((c) => c.includes(s.emph)) : -1;
  if (k < 0) return null;
  const c = s.say.slice(0, k).reduce((n, t) => n + t.length + 1, 0) + s.say[k].indexOf(s.emph);
  const until = says[k + 1] ?? end;
  const room = until - says[k] - 0.2;
  const dur = Math.min(room, Math.max(MARK_TIME, charAt(c + s.emph.length) - charAt(c)));
  // 자막이 뜬 뒤에 시작하고, 다음 자막으로 바뀌기 전에 다 칠함
  const from = Math.max(says[k] + 0.06, Math.min(charAt(c) - MARK_EARLY, until - dur - 0.08));
  return { k, from, to: from + dur };
}

/** 숫자를 말하는 덩어리 번호 */
function numberBeat(s) {
  const key = s.number.value.replace(/[\s,]/g, '');
  return Math.max(0, s.say.findIndex((c) => c.replace(/[\s,]/g, '').includes(key)));
}

const enterAt = (scene, a) => (a.at === 0 ? (scene.i === 0 ? 0 : 0.12) : Math.max(0, scene.says[Math.min(a.at, scene.says.length - 1)] - 0.12));

// ── 소리 ─────────────────────────────────────

/** 종이 조각이 붙는 '톡' 소리 (직접 만든 소리라 저작권 걱정 없음) */
function popSound() {
  const rnd = seeded(7);
  return Float32Array.from({ length: Math.round(AUDIO_RATE * 0.09) }, (_, i) => {
    const t = i / AUDIO_RATE;
    return (Math.sin(2 * Math.PI * (190 + 260 * Math.exp(-t * 70)) * t) * 0.16 + (rnd() - 0.5) * 0.1 * Math.exp(-t * 140)) * Math.exp(-t * 60);
  });
}

/** 장면이 넘어가는 '스윽' 소리 */
function swishSound() {
  const n = Math.round(AUDIO_RATE * CUT);
  const rnd = seeded(11);
  let low = 0;
  let prev = 0;
  return Float32Array.from({ length: n }, (_, i) => {
    const p = i / n;
    low += (0.05 + 0.3 * Math.sin(Math.PI * p)) * ((rnd() - 0.5) * 2 - low);
    const v = low - prev * 0.6;
    prev = low;
    return v * 0.09 * Math.sin(Math.PI * p) ** 2;
  });
}

/** 영상 전체 소리 (음성 + 효과음). 아무것도 없으면 null */
export function buildAudio(tl, { sfx = true } = {}) {
  const parts = tl.scenes.filter((s) => s.voice).map((s) => ({ ...s.voice, start: s.start + s.lead }));
  if (sfx) {
    const pop = { samples: popSound(), rate: AUDIO_RATE };
    const swish = { samples: swishSound(), rate: AUDIO_RATE };
    for (const s of tl.scenes) {
      if (s.i > 0) parts.push({ ...swish, start: s.start });
      for (const a of s.actors) {
        if (a.enter !== 'none') parts.push({ ...pop, start: s.start + enterAt(s, a) + ENTER * (a.enter === 'drop' ? 0.5 : 0.3) });
      }
    }
  }
  if (!parts.length) return null;
  const out = mixTracks(parts, tl.total);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, out[i]));
  return out;
}

// ── 종이 ─────────────────────────────────────

function newCanvas(w = W, h = H) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function grainTile() {
  const c = newCanvas(256, 256);
  const g = c.getContext('2d');
  const d = g.createImageData(256, 256);
  const rnd = seeded(3);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = rnd() < 0.5 ? 0 : 255;
    d.data[i] = v; d.data[i + 1] = v; d.data[i + 2] = v;
    d.data[i + 3] = Math.round(rnd() * 20);
  }
  g.putImageData(d, 0, 0);
  return c;
}

/** 가로로 찢은 종이의 아래쪽 면 */
function tornSheet(g, y, seed, depth = 26) {
  const rnd = seeded(seed);
  g.beginPath();
  g.moveTo(-80, H + 80);
  for (let x = -80; x <= W + 80; x += 18) g.lineTo(x, y + (rnd() - 0.5) * depth + Math.sin(x / 170 + seed) * depth * 0.7);
  g.lineTo(W + 80, H + 80);
  g.closePath();
}

/** 그림 없이 만드는 색종이 배경 */
function paperBackdrop(base, second, grain, seed) {
  const c = newCanvas();
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  tornSheet(g, 1180, seed);
  g.fillStyle = 'rgba(255,255,255,0.28)';
  g.fill();
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.28)';
  g.shadowBlur = 24;
  g.shadowOffsetY = -5;
  tornSheet(g, 1431, seed + 1);
  g.fillStyle = '#FBF8F1';
  g.fill();
  g.restore();
  tornSheet(g, 1442, seed + 1);
  g.fillStyle = second;
  g.fill();
  g.fillStyle = g.createPattern(grain, 'repeat');
  g.fillRect(0, 0, W, H);
  return c;
}

// ── 그리기 ────────────────────────────────────

/**
 * @param {{script:object, tracks:array, pieces:array, backdrops:object, font:object, accent:string, second:string, logo:object|null, account:string}} o
 *   pieces: 소품 번호-1 순서의 조각(없으면 null)
 */
export function createStage(o) {
  const tl = buildTimeline(o.script, o.tracks);
  const grain = grainTile();
  const papers = {
    paper: paperBackdrop(PAPER, o.second, grain, 21),
    accent: paperBackdrop(o.accent, INK, grain, 42),
  };
  const bgOf = (s) => (s.bg === 'A' || s.bg === 'B' ? o.backdrops?.[s.bg] : null) ?? papers[s.bg] ?? papers.paper;
  const family = fontStack(o.font);
  const weight = o.font.weights.heavy;
  const setFont = (ctx, px) => {
    ctx.font = `${weight} ${px}px ${family}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${-px * 0.025}px`;
  };
  const layers = [newCanvas(), newCanvas()]; // 넘기는 중인 두 장면

  function drawBackdrop(ctx, s, p) {
    const img = bgOf(s);
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const z = s.camera === 'in' ? 1.03 + 0.07 * p : s.camera === 'out' ? 1.1 - 0.07 * p : 1.08;
    const dx = s.camera === 'left' ? 30 * (0.5 - p) : s.camera === 'right' ? 30 * (p - 0.5) : 0;
    const k = Math.max(W / iw, H / ih) * z;
    ctx.drawImage(img, (W - iw * k) / 2 + dx, (H - ih * k) / 2, iw * k, ih * k);
  }

  /**
   * 조각 크기와 자리: 주인공 하나를 화면 가득 크게(화면 밖으로 잘려도 됨), 조연은 그 앞뒤에 겹쳐 놓음.
   * 앞줄(front)·대각선(diag)·모서리 클로즈업(corner)을 번갈아 써서 장면마다 구도가 다름
   */
  function placeActors(s) {
    const rank = { s: 0, m: 1, l: 2 };
    const list = s.actors.map((a, k) => ({ a, k, piece: o.pieces[a.prop - 1] })).filter((l) => l.piece);
    if (!list.length) return [];
    const fit = (l, w, h) => {
      l.scale = Math.min(w / l.piece.w, h / l.piece.h, MAX_UP) * ACTOR_SIZE;
      l.w = l.piece.w * l.scale;
      l.h = l.piece.h * l.scale;
    };
    const tall = (l) => l.piece.h > l.piece.w * 1.5; // 서 있는 사람처럼 긴 조각
    const solos = list.filter((l) => l.a.count === 1);
    const lead = [...(solos.length ? solos : list)].sort((x, y) => rank[y.a.size] - rank[x.a.size] || x.k - y.k)[0];
    const rest = list.filter((l) => l !== lead);
    const others = rest.filter((l) => l.a.count === 1).sort((x, y) => tall(y) - tall(x));
    const place = PLACES[lead.a.place];
    const side = place < 0.5 ? -1 : place > 0.5 ? 1 : s.i % 2 ? 1 : -1; // 주인공이 치우치는 쪽
    const number = s.type === 'number';

    // 주인공
    if (lead.a.count > 1) row(lead);
    else {
      const diag = others.some((l) => l.a.height === 'high') || (others.length && s.i % 3 === 2);
      const top = number ? 1120 : STAGE_TOP + (diag ? 130 : 0);
      const close = !rest.length && s.type !== 'ending' && !number; // 혼자 나오면 화면 밖으로 잘릴 만큼 클로즈업
      fit(lead, close ? 1180 : rest.length ? 900 : 980, tall(lead) ? 1300 : close ? 1300 : 1080);
      lead.x = W / 2 + side * (rest.length ? W * 0.2 : close ? W * 0.1 : 0);
      // 긴 조각은 자막 바로 아래부터 시작해 발이 화면 밖으로, 납작한 조각은 가운데에 묵직하게
      lead.bottom = Math.max(top + lead.h, lead.a.height === 'ground' ? GROUND + 40 : 1170 + lead.h / 2);
      lead.tilt = (tall(lead) ? 0.035 : close ? 0.12 : 0.075) * side * (s.i % 2 ? 1 : -1);
    }

    // 조연
    others.forEach((l, n) => {
      let kind = l.a.height === 'high' || n ? 'diag' : ['front', 'corner', 'diag'][s.i % 3];
      if (kind === 'corner' && tall(l)) kind = 'front';
      if (number) kind = 'front';
      // 셋이 나오는데 사람이 있으면 세 번째는 얼굴을 피해 맨 앞 아래에
      const low = n > 0 && (tall(lead) || others.some(tall));
      if (low) kind = 'front';
      const many = others.length > 1 ? 0.86 : 1;
      if (low) fit(l, 500, 420);
      else if (kind === 'corner') fit(l, 820 * many, 820 * many); // 카메라 바로 앞에 있는 듯 크게, 모서리에서 잘림
      else if (tall(l)) fit(l, 620 * many, 900 * many);
      else fit(l, 600 * many, 620 * many);
      l.x = W / 2 - side * (W / 2 - l.w * (kind === 'corner' ? 0.34 : 0.42));
      // 주인공 얼굴(위쪽 가운데)은 가리지 않게 바깥으로 밀어냄
      const face = lead.x - side * lead.w * 0.2;
      const inner = l.x + side * (l.w / 2);
      if (tall(lead) && (inner - face) * side > 0 && kind !== 'front') l.x -= inner - face;
      if (low) l.x = W / 2 - side * 70;
      l.bottom = low ? GROUND + 190 : kind === 'diag' ? STAGE_TOP + 10 + l.h : kind === 'corner' ? 1150 + l.h : GROUND + 90;
      l.tilt = (tall(l) ? 0.05 : 0.14) * side * (kind === 'front' ? 1 : -1);
    });
    rest.filter((l) => l.a.count > 1).forEach(row);

    /** 여럿이 늘어선 줄: 맨 앞에서 화면 양쪽 끝까지, 가까운 쪽일수록 크게 */
    function row(l) {
      const spread = 1 + QUEUE_GAP * (l.a.count - 1);
      fit(l, (W * 1.12) / spread, rest.length ? 820 : 1000);
      l.x = W / 2;
      l.bottom = GROUND + 110;
      l.tilt = 0;
      l.grow = 0.34 * (s.i % 2 ? 1 : -1);
    }
    return [lead, ...others, ...rest.filter((l) => l.a.count > 1)];
  }
  const spots = tl.scenes.map(placeActors);

  function drawActor(ctx, s, spot, z, local, p) {
    const { a, k } = spot;
    const t0 = enterAt(s, a);
    const tq = Math.floor(local * STEP_FPS) / STEP_FPS;
    if (a.enter !== 'none' && tq < t0) return;
    const { piece, scale, w, h, x: cx0, bottom, tilt, grow = 0 } = spot;
    const gap = QUEUE_GAP;
    const span = w * gap * (a.count - 1);
    // 앞쪽 조각일수록 카메라에 더 많이 반응 (깊이감)
    const depth = 1 + z * 0.5;
    const push = s.camera === 'in' ? 0.035 * p * depth : s.camera === 'out' ? 0.035 * (1 - p) * depth : 0;
    const pan = (s.camera === 'left' ? 0.5 - p : s.camera === 'right' ? p - 0.5 : 0) * 60 * depth;
    // 자막이 바뀔 때마다 서 있는 조각이 통통 튀며 반응
    const beat = [...s.says].reverse().find((v) => v <= tq) ?? 0;
    const since = tq - beat;
    const hop = beat > t0 + ENTER && since < 0.34 ? Math.sin((since / 0.34) * Math.PI) : 0;
    for (let n = 0; n < a.count; n++) {
      const t = tq - t0 - n * 0.09;
      if (a.enter !== 'none' && t < 0) continue;
      const q = a.enter === 'none' ? 1 : clamp01(t / ENTER);
      let x = cx0 - span / 2 + n * w * gap + pan;
      let y = bottom - hop * 15;
      let sc = (1 + push + hop * 0.018) * (a.count > 1 ? 1 + grow * (n / (a.count - 1) - 0.5) : 1);
      let rot = tilt * TILT + hop * 0.02 * ((n + k) % 2 ? -1 : 1);
      if (a.enter === 'pop') sc *= Math.max(0.02, backOut(q));
      if (a.enter === 'drop') y -= (1 - bounceOut(q)) * (bottom + 60);
      if (a.enter === 'left') { x -= (1 - backOut(q)) * (cx0 + w); rot -= (1 - q) * 0.16; }
      if (a.enter === 'right') { x += (1 - backOut(q)) * (W - cx0 + w); rot += (1 - q) * 0.16; }
      if (a.enter === 'rise') y += (1 - backOut(q)) * (H - bottom + h);
      // 스톱모션 손떨림: 1초에 4번 아주 조금씩 다른 각도로 놓임
      const jig = seeded(s.i * 31 + k * 7 + n, Math.floor(local * 4));
      rot += (jig() - 0.5) * 0.018;
      x += (jig() - 0.5) * 4;
      if (a.loop === 'none') rot += Math.sin((tq * Math.PI * 2) / 3.2 + n + k) * 0.011;
      const turn = tq * Math.PI * 2;
      const ph = n * 1.3 + k;
      let pivotTop = false;
      if (a.loop === 'float') y += Math.sin(turn / 2.4 + ph) * 14;
      if (a.loop === 'wave') { y += Math.sin(turn / 1.9 + ph) * 12; rot += Math.sin(turn / 1.9 + ph + 1) * 0.075 * TILT; }
      if (a.loop === 'shake') { rot += Math.sin(turn * 4 + ph) * 0.035 * TILT; x += Math.cos(turn * 4.5) * 3; }
      if (a.loop === 'march') { y -= Math.abs(Math.sin(turn * 0.85 + ph)) * 12; rot += Math.sin(turn * 0.85 + ph) * 0.035 * TILT; }
      if (a.loop === 'swing') { rot += Math.sin(turn / 1.8 + ph) * 0.085 * TILT; pivotTop = true; }
      const u = scale * sc;
      ctx.save();
      ctx.translate(x, pivotTop ? y - h : y);
      ctx.rotate(rot);
      ctx.scale(u, u);
      const ox = -piece.w / 2 - piece.pad;
      const oy = (pivotTop ? 0 : -piece.h) - piece.pad;
      ctx.drawImage(piece.shadow, ox + 12 / u, oy + 14 / u);
      ctx.drawImage(piece.image, ox, oy);
      ctx.restore();
    }
  }

  /** 글을 폭에 맞춰 최대 3줄로. 줄 길이가 비슷해지게 나눔 */
  function wrap(ctx, text, px, maxW, keep = '') {
    // 핵심 낱말은 띄어쓰기가 있어도 한 줄에 둠 (형광펜이 끊기지 않게)
    const words = (keep ? text.replace(keep, keep.replaceAll(' ', '\u0001')) : text).split(' ').map((w) => w.replaceAll('\u0001', ' '));
    for (let size = px; size >= 44; size -= 4) {
      setFont(ctx, size);
      const width = (a, b) => ctx.measureText(words.slice(a, b).join(' ')).width;
      for (let n = 1; n <= Math.min(3, words.length); n++) {
        let best = null;
        const visit = (from, left, cuts, widest) => {
          if (left === 1) {
            const last = Math.max(widest, width(from, words.length));
            if (last <= maxW && (!best || last < best.widest)) best = { widest: last, cuts: [...cuts, words.length] };
            return;
          }
          for (let j = from + 1; j <= words.length - left + 1; j++) visit(j, left - 1, [...cuts, j], Math.max(widest, width(from, j)));
        };
        visit(0, n, [], 0);
        if (best) {
          let a = 0;
          return { size, lines: best.cuts.map((b) => { const l = words.slice(a, b).join(' '); a = b; return l; }) };
        }
      }
    }
    return { size: 44, lines: [text] };
  }
  const wrapCache = new Map(); // 글|크기|폭 → 줄 나눔 (프레임마다 다시 재지 않게)

  /** 종이 띠 위에 글. 핵심 낱말은 포인트 색 띠 */
  function drawStrips(ctx, text, { y, px, emph = '', paint = 1, hotColor = o.accent, seed, maxW = 900 }) {
    const key = `${text}|${px}|${maxW}|${emph}`;
    if (!wrapCache.has(key)) wrapCache.set(key, wrap(ctx, text, px, maxW, emph));
    const { size, lines } = wrapCache.get(key);
    const lineH = size * 1.42;
    const padX = size * 0.3;
    const rnd = seeded(seed);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    setFont(ctx, size);
    lines.forEach((line, i) => {
      const at = emph ? line.indexOf(emph) : -1;
      const runs = at < 0 ? [[line, false]]
        : [[line.slice(0, at), false], [emph, true], [line.slice(at + emph.length), false]].filter(([t]) => t);
      const total = runs.reduce((n, [t]) => n + ctx.measureText(t).width, 0);
      ctx.save();
      ctx.translate(W / 2, y + (i - (lines.length - 1) / 2) * lineH);
      ctx.rotate((rnd() - 0.5) * 0.026);
      const strip = (x, w, h, color) => {
        const j = () => (rnd() - 0.5) * size * 0.07;
        ctx.shadowColor = 'rgba(0,0,0,0.3)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 5;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(x + j(), -h / 2 + j());
        ctx.lineTo(x + w + j(), -h / 2 + j());
        ctx.lineTo(x + w + j(), h / 2 + j());
        ctx.lineTo(x + j(), h / 2 + j());
        ctx.closePath();
        ctx.fill();
        ctx.shadowColor = 'transparent';
      };
      strip(-total / 2 - padX, total + padX * 2, size * 1.3, '#FFFDF8');
      const r = runs.findIndex(([, hot]) => hot);
      const starts = [];
      runs.reduce((x, [t]) => { starts.push(x); return x + ctx.measureText(t).width; }, -total / 2);
      const write = (k, color) => { ctx.fillStyle = color; ctx.fillText(runs[k][0], starts[k], size * 0.05); };
      if (r >= 0) {
        write(r, INK);
        // 형광펜: 낱말이 줄 어디에 있든 실제 글자 모양 양쪽으로 똑같이 남기고, 왼쪽부터 paint(0~1)만큼만 보이게 함
        const m = ctx.measureText(runs[r][0]);
        const pad = size * 0.1;
        const left = starts[r] - m.actualBoundingBoxLeft - pad;
        const right = starts[r] + m.actualBoundingBoxRight + pad;
        const half = size * 0.56;
        const slant = size * 0.12; // 펜촉처럼 비스듬한 끝
        const tip = left - slant + (right - left + slant * 2) * paint;
        const wob = () => (rnd() - 0.5) * size * 0.03;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(left - size, -size);
        ctx.lineTo(tip + slant, -size);
        ctx.lineTo(tip - slant, size);
        ctx.lineTo(left - size, size);
        ctx.closePath();
        ctx.clip();
        ctx.fillStyle = hotColor;
        ctx.beginPath();
        ctx.moveTo(left, -half + wob());
        ctx.lineTo(right, -half + wob());
        ctx.lineTo(right, half + wob());
        ctx.lineTo(left, half + wob());
        ctx.closePath();
        ctx.fill();
        write(r, contrastText(hotColor));
        ctx.restore();
      }
      runs.forEach((_, k) => { if (k !== r) write(k, INK); }); // 옆 글자는 형광펜 위에
      ctx.restore();
    });
  }

  function drawCaption(ctx, s, local) {
    let k = -1;
    while (k + 1 < s.says.length && local >= s.says[k + 1]) k += 1;
    if (k < 0) return;
    const big = s.type === 'hook' || s.type === 'ending';
    const q = s.i === 0 && k === 0 ? 1 : clamp01((local - s.says[k]) / 0.18);
    const y = s.type === 'ending' && !s.actors.length ? 760 : CAPTION_Y;
    const z = 0.86 + 0.14 * backOut(q);
    ctx.save();
    ctx.translate(W / 2, y);
    ctx.scale(z, z);
    ctx.globalAlpha = Math.min(1, q * 2 + 0.2);
    ctx.translate(-W / 2, -y);
    drawStrips(ctx, s.say[k], { y, px: big ? 116 : 96, emph: s.mark?.k === k ? s.emph : '', paint: s.mark ? easeMark(clamp01((local - s.mark.from) / (s.mark.to - s.mark.from))) : 0, hotColor: s.bg === 'accent' ? o.second : o.accent, seed: s.i * 13 + k });
    ctx.restore();
  }

  function drawNumber(ctx, s, local) {
    const t = local - s.says[numberBeat(s)];
    if (t < 0) return;
    const q = clamp01(t / ENTER);
    const { value, unit, label } = s.number;
    const raw = value.replace(/,/g, '');
    let shown = value;
    if (/^\d+(\.\d+)?$/.test(raw)) {
      const dec = (raw.split('.')[1] ?? '').length;
      const v = Number(raw) * (1 - (1 - clamp01(t / COUNT)) ** 3);
      shown = v.toLocaleString('ko-KR', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: value.includes(',') });
    }
    const cy = s.actors.length ? 880 : 1000;
    ctx.save();
    ctx.translate(W / 2, cy);
    ctx.rotate(-0.025);
    const z = Math.max(0.02, backOut(q));
    ctx.scale(z, z);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    let px = 270;
    let nw = 0;
    let uw = 0;
    for (; px > 90; px -= 10) {
      setFont(ctx, px);
      nw = ctx.measureText(value).width;
      setFont(ctx, px * 0.42);
      uw = unit ? ctx.measureText(unit).width + px * 0.1 : 0;
      if (nw + uw <= 800) break;
    }
    const w = nw + uw + 110;
    const h = px * 1.45;
    const bg = s.bg === 'accent' ? '#FFFDF8' : o.accent;
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = bg;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = contrastText(bg);
    setFont(ctx, px);
    ctx.fillText(shown, -(nw + uw) / 2 + (nw - ctx.measureText(shown).width), px * 0.04);
    setFont(ctx, px * 0.42);
    if (unit) ctx.fillText(unit, -(nw + uw) / 2 + nw + px * 0.1, px * 0.2);
    ctx.restore();
    if (label && q >= 1) drawStrips(ctx, label, { y: cy + h / 2 + 62, px: 54, seed: s.i + 90 });
  }

  function drawEnding(ctx, s, local) {
    if (!o.logo && !o.account) return;
    const q = clamp01((local - s.says[s.says.length - 1] - 0.4) / ENTER);
    if (q <= 0) return;
    const y = s.actors.length ? END_GROUND + 78 : 1130;
    const z = Math.max(0.02, backOut(q));
    const r = 46;
    setFont(ctx, 46);
    const side = o.logo && o.account ? r + 12 : 0; // 로고와 계정 이름을 나란히 놓고 함께 가운데로
    const textW = o.account ? ctx.measureText(o.account).width + 28 : 0;
    if (o.logo) {
      ctx.save();
      ctx.translate(W / 2 - (side ? textW / 2 + 6 : 0), y);
      ctx.scale(z, z);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.clip();
      ctx.drawImage(o.logo, -r, -r, r * 2, r * 2);
      ctx.restore();
    }
    if (o.account) {
      ctx.save();
      ctx.translate(W / 2 + side, y);
      ctx.scale(z, z);
      ctx.translate(-W / 2, -y);
      drawStrips(ctx, o.account, { y, px: 46, seed: 77 });
      ctx.restore();
    }
  }

  function drawScene(ctx, s, local) {
    ctx.globalAlpha = 1;
    const p = clamp01(local / s.len);
    // 핵심 낱말을 읽는 동안 화면이 살짝 다가감
    const z = s.mark ? 1 + ZOOM * easeInOut(clamp01((local - s.mark.from) / 0.5)) : 1;
    ctx.save();
    ctx.translate(W / 2, 1100);
    ctx.scale(z, z);
    ctx.translate(-W / 2, -1100);
    drawBackdrop(ctx, s, p);
    spots[s.i].forEach((spot, n) => drawActor(ctx, s, spot, n, local, p));
    ctx.restore();
    if (s.type === 'number') drawNumber(ctx, s, local);
    if (s.type === 'ending') drawEnding(ctx, s, local);
    drawCaption(ctx, s, local);
  }

  /** 새 장면이 찢은 종이처럼 덮으며 들어옴. 방향은 장면마다 바뀜 */
  function drawCut(ctx, s, local) {
    const prev = tl.scenes[s.i - 1];
    drawScene(layers[0].getContext('2d'), prev, prev.len + local * 0.3);
    drawScene(layers[1].getContext('2d'), s, local);
    const p = easeInOut(local / CUT);
    const dir = ['right', 'up', 'left'][s.i % 3];
    ctx.drawImage(layers[0], 0, 0);
    ctx.fillStyle = `rgba(0,0,0,${0.25 * p})`;
    ctx.fillRect(0, 0, W, H);
    const edge = (inset) => {
      const rnd = seeded(s.i + 5);
      const long = dir === 'up' ? W : H;
      const pos = dir === 'up' ? (H + 40) * (1 - p) - 40 * p : dir === 'right' ? (W + 40) * (1 - p) - 40 * p : (W + 40) * p - 40 * (1 - p);
      const sign = dir === 'left' ? -1 : 1;
      ctx.beginPath();
      for (let d = -40, i = 0; d <= long + 40; d += 26, i++) {
        const j = pos + sign * inset + (rnd() - 0.5) * 22;
        const pt = dir === 'up' ? [d, j] : [j, d];
        if (i) ctx.lineTo(...pt); else ctx.moveTo(...pt);
      }
      const far = dir === 'up' ? H + 80 : dir === 'right' ? W + 80 : -80;
      ctx.lineTo(...(dir === 'up' ? [long + 40, far] : [far, long + 40]));
      ctx.lineTo(...(dir === 'up' ? [-40, far] : [far, -40]));
      ctx.closePath();
    };
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 40;
    edge(-16);
    ctx.fillStyle = '#FBF8F1';
    ctx.fill();
    ctx.restore();
    ctx.save();
    edge(6);
    ctx.clip();
    ctx.drawImage(layers[1], 0, 0);
    ctx.restore();
  }

  const grainFill = layers[0].getContext('2d').createPattern(grain, 'repeat');

  function draw(ctx, t) {
    const list = tl.scenes;
    let i = list.length - 1;
    while (i > 0 && t < list[i].start) i -= 1;
    const local = Math.max(0, t - list[i].start);
    if (i > 0 && local < CUT) drawCut(ctx, list[i], local);
    else drawScene(ctx, list[i], local);
    // 종이 결: 1초에 6번 자리를 옮겨 살아 있는 느낌
    const g = seeded(9, Math.floor(t * 6));
    ctx.save();
    ctx.translate(-Math.floor(g() * 256), -Math.floor(g() * 256));
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = grainFill;
    ctx.fillRect(0, 0, W + 256, H + 256);
    ctx.restore();
  }

  return { total: tl.total, timeline: tl, draw };
}

/** 이 장면표를 그릴 때 쓰는 글자 전부 (폰트 미리 불러오기용) */
export const stageText = (script, account = '') => script.scenes
  .map((s) => s.say.join('') + s.number.value + s.number.unit + s.number.label).join('') + account + '0123456789,.';
