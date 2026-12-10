// 비용 계산
//  - 실제 비용: API 응답의 usage(토큰 수) × 토큰 단가
//  - 예상 비용: 같은 모델·품질·사이즈의 실측 평균, 없으면 config 의 추정치
//  - 누적 사용액: 이 브라우저에서 생성한 실제 비용 합계

import { MODEL_PRICES, PRICE_ESTIMATE, QUALITY_OPTIONS, USD_KRW } from './config.js?v=20261210104345';

const HISTORY_KEY = 'cardnews.usageHistory.v1';
const SPEND_KEY = 'cardnews.spend.v1';
const HISTORY_CAP = 20; // 최근 20회 정도의 평균만 반영

const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장 불가 시 무시 */ }
};

function byPrefix(table, model) {
  const key = Object.keys(table)
    .filter((k) => k !== 'default' && model.startsWith(k))
    .sort((a, b) => b.length - a.length)[0];
  return key ? table[key] : table.default ?? null;
}

export const qualityOptionsFor = (model) => byPrefix(QUALITY_OPTIONS, model);
export const priceFor = (model) => byPrefix(MODEL_PRICES, model);

/** usage → USD. 단가를 모르면 null */
export function costFromUsage(model, usage) {
  const price = priceFor(model);
  if (!price || !usage) return null;
  const details = usage.input_tokens_details ?? {};
  const imageIn = details.image_tokens ?? 0;
  const textIn = details.text_tokens ?? Math.max(0, (usage.input_tokens ?? 0) - imageIn);
  const out = usage.output_tokens ?? 0;
  return (textIn * price.textIn + imageIn * price.imageIn + out * price.imageOut) / 1e6;
}

const historyKey = (model, quality, size) => `${model}|${quality}|${size}`;

export function recordUsage(model, quality, size, usd) {
  const history = read(HISTORY_KEY, {});
  const key = historyKey(model, quality, size);
  const entry = history[key] ?? { n: 0, usd: 0 };
  if (entry.n >= HISTORY_CAP) {
    // 오래된 기록의 비중을 줄여 최근 가격 변화를 따라가게 함
    entry.usd = (entry.usd / entry.n) * (HISTORY_CAP - 1);
    entry.n = HISTORY_CAP - 1;
  }
  entry.n += 1;
  entry.usd += usd;
  history[key] = entry;
  write(HISTORY_KEY, history);
}

/** @returns {{usd:number, measured:boolean} | null} */
export function estimateCost(model, quality, size) {
  const entry = read(HISTORY_KEY, {})[historyKey(model, quality, size)];
  if (entry?.n) return { usd: entry.usd / entry.n, measured: true };
  if (PRICE_ESTIMATE[quality] != null) return { usd: PRICE_ESTIMATE[quality], measured: false };
  return null;
}

export const getSpend = () => read(SPEND_KEY, { usd: 0, count: 0, since: new Date().toISOString() });

export function addSpend(usd) {
  const spend = getSpend();
  spend.usd += usd;
  spend.count += 1;
  write(SPEND_KEY, spend);
  return spend;
}

export const formatUsd = (usd) => `$${usd < 0.1 ? usd.toFixed(3) : usd.toFixed(2)}`;
export const formatKrw = (usd) => `${(Math.round((usd * USD_KRW) / 10) * 10).toLocaleString('ko-KR')}원`;
