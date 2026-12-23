// 원문으로 구성 기본 흐름: 한 번에 쓰기 (compose.js)
// 예전에 있던 '빠진 설명 검토' 호출은 2026.12 프롬프트 교체 때 뺌 (검토가 오히려 글을 늘이고 흐리게 만듦)

import { TEXT_MODEL } from './config.js?v=20261223160418';
import { buildComposeRequest, curationToSlides } from './compose.js?v=20261223160418';
import { requestStructured } from './providers/openai-text.js?v=20261223160418';

const spendOf = (usage) => (usage ? ((usage.input_tokens ?? 0) * TEXT_MODEL.price.input + (usage.output_tokens ?? 0) * TEXT_MODEL.price.output) / 1e6 : 0);

/** 한 번 호출로 원고 받기 */
export async function composeOnce({ apiKey, reasoning, opts, onSpend = () => {} }) {
  const { data, usage } = await requestStructured({ apiKey, model: TEXT_MODEL.id, reasoning, ...buildComposeRequest(opts) });
  onSpend(spendOf(usage));
  return opts.kind === 'curation' ? curationToSlides(data, opts) : data;
}
