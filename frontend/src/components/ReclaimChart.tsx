import StockTagButtons from '@/components/StockTagButtons';
import type { Preview } from '@/hooks/useChartPreviews';
import CandleChart from '@/components/CandleChart';
import NaverChartBadge from '@/components/NaverChartBadge';
import { marketMoney } from '@/lib/market';
import type { Instrument, Reclaim } from '@/lib/trading';

const pct = (v: number) => (v > 0 ? '+' : '') + v.toFixed(2) + '%';

export function StockHeading({ item }: { item: Instrument }) {
  return <div className="flex flex-wrap items-center justify-between gap-2">
    <div><h3 className="text-lg font-semibold">{item.name}</h3>
      <p className="text-xs text-muted-foreground">{item.symbol} · {item.exchange}</p></div>
    <NaverChartBadge stock={item} />
  </div>;
}

export function ReclaimChart({ item, preview }: { item: Reclaim; preview?: Preview }) {
  return <>
    <StockHeading item={item} />
    <ReclaimDetails item={item} />
    <CandleChart item={item} {...(preview ?? { bars: [] })} marker={{ date: item.breakout, label: '재돌파' }}>
      <StockTagButtons stockId={item.id} name={item.name} />
    </CandleChart>
    <StockTagButtons stockId={item.id} name={item.name} />
  </>;
}

export function ReclaimDetails({ item }: { item: Reclaim }) {
  const { pattern: p, market } = item;
  return (
    <div className="rounded-lg bg-muted/60 px-3 py-2 text-sm space-y-1.5">
      <div className="flex flex-wrap gap-x-3 justify-between font-semibold">
        <span>{item.breakout} 재돌파</span>
        <span>돌파 시 이격 {pct(p.breakout_distance ?? item.ma90_distance)}</span>
      </div>
      {p.last_above_ma200_date && <p className="text-xs text-orange-700 dark:text-orange-400">최근 200일선 상회일 {p.last_above_ma200_date}</p>}
      <p className="text-xs">첫 돌파 {p.first_breakout_date} → 이탈 {p.lost_date}</p>
      <p className="text-xs">전저점 {p.low_date} · {marketMoney(p.low_price, market)}</p>
      <p className="text-xs">이탈 후 최저 종가 {p.base_low_date} · {marketMoney(p.base_low, market)}</p>
      <p className="text-xs text-muted-foreground">이탈 후 {p.base_sessions}거래일 · 고점 대비 저점 {pct(p.decline_percent)} · 90일선 {marketMoney(p.ma90, market)}</p>
    </div>
  );
}
