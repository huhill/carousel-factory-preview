// 이미지 생성 프로바이더 레지스트리
// 새 서비스로 교체하려면 같은 형태({ id, label, generate() })의 파일을 만들어 여기에 등록하고
// config.js 의 IMAGE_DEFAULTS.provider 를 바꾸면 됩니다.
// generate()는 { src, usage } 를 돌려줘야 합니다.
//   src   : data URL(또는 CORS 허용된 URL)
//   usage : 토큰 사용량(OpenAI 형식). 없으면 null → 실제 비용 표시 생략
// sizeFor(shape)는 선택 사항이며, 비용 실측 기록을 사이즈별로 나누는 데 씁니다.

import { openaiProvider } from './openai.js?v=20261210112943';

export const PROVIDERS = {
  [openaiProvider.id]: openaiProvider,
};

export function getProvider(id) {
  const provider = PROVIDERS[id];
  if (!provider) throw new Error(`등록되지 않은 이미지 프로바이더: ${id}`);
  return provider;
}
