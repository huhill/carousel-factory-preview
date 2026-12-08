// 직접 넣은 사진을 톤 기준으로 골랐을 때: 사진은 이미지 모델에 보내지 않고, 글 모델이 읽은 특징 메모만 씀
//  - 얼굴이 전달되지 않으므로 인물을 그대로 베끼지 않고 복장·사물·분위기만 비슷해짐
//  - 사진마다 한 번만 읽고 기억 (작업 보관·세트에도 메모가 같이 저장됨)

import { TEXT_MODEL } from './config.js?v=20261208134747';
import { addSpend } from './pricing.js?v=20261208134747';
import { requestStructured } from './providers/openai-text.js?v=20261208134747';

const MAX_SIDE = 768; // 특징만 읽으면 되므로 작게 줄여 보냄
const FIELDS = ['mood', 'objects', 'person'];
const notes = new WeakMap();

export const photoNote = (img) => (img ? notes.get(img) ?? null : null);

/** 저장된 메모 되살리기 (형식이 맞을 때만) */
export function setPhotoNote(img, note) {
  if (!img || !note || typeof note !== 'object') return;
  notes.set(img, Object.fromEntries(FIELDS.map((k) => [k, String(note[k] ?? '').replace(/\s+/g, ' ').trim().slice(0, 300)])));
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: FIELDS,
  properties: {
    mood: { type: 'string', description: 'Lighting, color mood and setting, in one short English phrase' },
    objects: { type: 'string', description: 'Up to 4 distinctive objects, comma separated, in English. Empty string if none' },
    person: {
      type: 'string',
      description: 'If a person is the subject: hairstyle and hair color, clothing, accessories, posture, in one short English phrase. Empty string if no person',
    },
  },
};

function smallJpeg(img) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}

/** 메모가 없으면 한 번 읽어옴. @returns {Promise<boolean>} 메모를 쓸 수 있는지 */
export async function ensurePhotoNote(img, apiKey) {
  if (photoNote(img)) return true;
  try {
    const { data, usage } = await requestStructured({
      apiKey,
      model: TEXT_MODEL.id,
      reasoning: 'none',
      instructions: 'Describe this photo as loose visual inspiration for an illustrator. Never identify or name anyone. '
        + 'Do not describe facial features, ethnicity, or any text or logos in the photo.',
      input: [{ role: 'user', content: [{ type: 'input_image', image_url: smallJpeg(img), detail: 'auto' }] }],
      schemaName: 'photo_note',
      schema: SCHEMA,
    });
    if (usage) addSpend(((usage.input_tokens ?? 0) * TEXT_MODEL.price.input + (usage.output_tokens ?? 0) * TEXT_MODEL.price.output) / 1e6);
    if (!FIELDS.some((k) => data?.[k])) return false;
    setPhotoNote(img, data);
    return true;
  } catch (e) {
    console.warn('사진 특징 읽기 실패', e);
    return false;
  }
}
