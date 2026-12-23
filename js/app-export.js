// PNG · ZIP 다운로드

import { saveDraft, slides, state } from './app-state.js?v=20261223101506';
import { EXPORT_FORMATS, TEXT_MODEL } from './config.js?v=20261223101506';
import { addSpend } from './pricing.js?v=20261223101506';
import { requestStructured } from './providers/openai-text.js?v=20261223101506';
import { plainText } from './render.js?v=20261223101506';
import { notify } from './app-ui.js?v=20261223101506';
import { cards, renderNow } from './app-cards.js?v=20261223101506';
import { captionForCopy } from './app-compose.js?v=20261223101506';
import { currentSetFile } from './app-library.js?v=20261223101506';

// ── 다운로드 ───────────────────────────────────

// ── 저장 형식 · 파일 이름: 날짜_핵심어_종류 ─────────────────

const exportFormat = () => EXPORT_FORMATS.find((f) => f.id === state.settings.exportFormat) ?? EXPORT_FORMATS[0];
export const exportLabel = () => exportFormat().ext.toUpperCase();

/** 카드 그림 → 파일 (설정의 저장 형식) */
export const canvasBlob = (canvas) => new Promise((resolve, reject) => {
  const f = exportFormat();
  canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('이미지 변환 실패'))), f.type, f.quality);
});

/** 오늘 날짜 YYYYMMDD */
export const dateStamp = () => {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
};

/** 파일 이름에 쓸 수 있게 정리 (꾸밈 기호·괄호·금지 글자 빼고, 띄어쓰기는 -) */
const cleanForFile = (t) => plainText(t ?? '')
  .replace(/[《》〈〉『』「」"'“”‘’()[\]{}]/g, '')
  .replace(/[\\/:*?<>|#%&]/g, '')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/ /g, '-');

/** 핵심어를 못 구했을 때: 제목 앞 세 단어 */
const firstWords = () => cleanForFile(plainText(state.title ?? '').split(/\s+/).filter(Boolean).slice(0, 3).join(' '));

const KEYWORD_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['keyword'],
  properties: { keyword: { type: 'string', description: '조사 없는 명사 1~2단어' } },
};

/**
 * 파일 이름용 핵심어: 원문 구성 때 받은 것 → 없으면 AI로 한 번 뽑아 기억(1원 미만) → 키가 없거나 실패하면 앞 세 단어
 */
export async function fileKeyword() {
  const title = state.title ?? '';
  if (!title.trim()) return '제목없음';
  const known = state.fileKeys?.[title];
  if (known) return cleanForFile(known) || firstWords();
  if (state.apiKey) {
    try {
      const { data, usage } = await requestStructured({
        apiKey: state.apiKey, model: TEXT_MODEL.id, reasoning: 'none',
        instructions: '카드뉴스 썸네일 제목에서 이 카드뉴스가 다루는 핵심 대상을 파일 이름용으로 뽑는다. '
          + '조사 없는 명사 1~2단어. 예: "10번 우승한 감독이 처음 가르친 것" → "감독", '
          + '"총균쇠의 저자 재레드 다이아몬드의 어린 시절" → "재레드 다이아몬드".',
        input: plainText(title).replace(/\n/g, ' '),
        schemaName: 'file_keyword', schema: KEYWORD_SCHEMA,
      });
      const kw = (data?.keyword ?? '').trim();
      if (usage) addSpend(((usage.input_tokens ?? 0) * TEXT_MODEL.price.input + (usage.output_tokens ?? 0) * TEXT_MODEL.price.output) / 1e6);
      if (kw) {
        state.fileKeys = { ...state.fileKeys, [title]: kw };
        saveDraft();
        return cleanForFile(kw) || firstWords();
      }
    } catch { /* 앞 세 단어로 */ }
  }
  return firstWords() || '제목없음';
}

/** 날짜_핵심어 (모든 저장 파일의 앞부분) */
export const fileStem = async () => `${dateStamp()}_${await fileKeyword()}`;

/** 장별 이미지: 날짜_핵심어_01.png */
export const fileName = (stem, i) => `${stem}_${String(i + 1).padStart(2, '0')}.${exportFormat().ext}`;

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadZip() {
  if (!window.JSZip) return notify('ZIP 라이브러리를 불러오지 못했습니다. 네트워크를 확인하세요.', 'error');
  const stem = await fileStem();
  const zip = new window.JSZip();
  const list = slides();
  // 그림이 없는 장도 '이미지 생성 전' 문구 없이 내보냄 (다 받은 뒤 화면은 원래대로)
  // toBlob 은 부르는 순간의 그림을 복사하므로, 다 불러 둔 뒤 바로 화면을 되돌려도 됨
  renderNow(true);
  const blobs = list.map((sl) => canvasBlob(cards.get(sl.slot.id).canvas));
  renderNow();
  (await Promise.all(blobs)).forEach((b, i) => zip.file(fileName(stem, i), b));
  const captionText = captionForCopy();
  if (captionText) zip.file('caption.txt', captionText);
  // 나중에 다시 고칠 수 있게 세트 파일도 함께 (보관함 '파일 가져오기'에서 이 ZIP을 그대로 열 수 있음)
  try {
    zip.file(`${stem}.cardset`, await currentSetFile());
  } catch (e) {
    console.warn('세트 파일 넣기 실패', e);
    notify('카드 이미지는 받았지만 세트 파일(.cardset)은 넣지 못했습니다. 보관함의 세트를 지우지 마세요.', 'error');
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, `${stem}_카드뉴스.zip`);
}
