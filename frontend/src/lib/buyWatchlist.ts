import type { Account, Reclaim } from './trading';

export type WatchRow = { item: Reclaim; scheduled: boolean; status: string };

function observationStatus(a: Account, item: Reclaim) {
  if (item.pattern.sessions_since_breakout > 0) return '지난 신호';
  if (item.pattern.breakout_distance > 5 + 1e-9) return '이격 5% 초과';
  const trend = a.trends[item.market === 'US' ? 'NASDAQ' : item.exchange ?? ''];
  if (!trend) return '지수 미확인';
  if (trend.blocked) return '지수 하락';
  if (a.buy || a.paper?.outcome?.fills.some(fill => fill.side === '매수')) return '다른 종목 선정';
  return '매수 보류';
}

// Only the server's outstanding pick can be scheduled. Past signals stay observational.
export function watchRows(a?: Account): WatchRow[] {
  if (!a) return [];
  const rows = (a.watch ?? []).map(item => ({ item, scheduled: false, status: observationStatus(a, item) }));
  if (a.buy) rows.unshift({
    item: a.buy, scheduled: true, status: a.target === a.last_open ? '시가 확인 중' : '모의매수 예정',
  });
  return rows;
}

export function bySignal(a: WatchRow, b: WatchRow) {
  return Number(b.scheduled) - Number(a.scheduled)
    || a.item.pattern.sessions_since_breakout - b.item.pattern.sessions_since_breakout
    || b.item.breakout.localeCompare(a.item.breakout);
}
