export type Market = 'US' | 'KR';
export const marketName = (market: string) => market === 'KR' ? '한국' : '미국';

export function marketMoney(value: number, market: string, compact = false) {
  return new Intl.NumberFormat(market === 'KR' ? 'ko-KR' : 'en-US', {
    style: 'currency',
    currency: market === 'KR' ? 'KRW' : 'USD',
    notation: compact ? 'compact' : 'standard',
    maximumFractionDigits: compact ? 1 : market === 'KR' ? 0 : 2,
  }).format(value);
}

export function marketCap(value: number | undefined, market: string) {
  if (value == null) return '—';
  // US listings store thousands of dollars. Korean listings store won.
  return marketMoney(market === 'US' ? value * 1000 : value, market, true);
}
