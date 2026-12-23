'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownRight, ArrowUpRight, Bot, CalendarDays, Plus, RefreshCw } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useChartPreviews, type Preview } from '@/hooks/useChartPreviews';
import AppLayout from '@/components/AppLayout';
import CandleChart from '@/components/CandleChart';
import NaverChartBadge from '@/components/NaverChartBadge';
import { Button } from '@/components/ui/button';
import api from '@/lib/api';
import { marketMoney, marketName, type Market } from '@/lib/market';
import type { Account, Action, Holding, Instrument, Reclaim, PaperStats, PaperFill } from '@/lib/trading';
import FillDialog from './FillDialog';

const pct = (v: number) => (v > 0 ? '+' : '') + v.toFixed(2) + '%';
const boardNames: Record<string, string> = { NASDAQ: '나스닥종합', KOSPI: '코스피', KOSDAQ: '코스닥' };

function Performance({ stats }: { stats: PaperStats }) {
  return <section className="space-panel overflow-hidden">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 text-sm">
      <h2 className="font-semibold">모의계좌 성과</h2>
      <span className="text-xs text-muted-foreground">{stats.start ? stats.start + ' 시작 · ' : ''}초기 자금 {marketMoney(stats.capital, 'KR')}</span>
    </div>
    <dl className="grid grid-cols-2 gap-x-2 gap-y-4 p-4 @2xl:grid-cols-4">
      {[
        ['평가 자산', stats.equity === null ? '평가 대기' : marketMoney(stats.equity, 'KR')],
        ['누적 손익', stats.profit === null ? '—' : marketMoney(stats.profit, 'KR')],
        ['누적 수익률', stats.return_pct === null ? '—' : pct(stats.return_pct)],
        ['승률', stats.win_pct === null ? '—' : stats.win_pct.toFixed(1) + '%'],
      ].map(([key, value], i) => <div key={key}>
        <dt className="text-xs text-muted-foreground">{key}</dt>
        <dd className={'mt-1 font-semibold text-base sm:text-xl ' + (i === 1 || i === 2 ? (stats.profit ?? 0) > 0 ? 'text-rose-600 dark:text-rose-400' : (stats.profit ?? 0) < 0 ? 'text-blue-600 dark:text-blue-400' : '' : '')}>{value}</dd>
        {i === 3 && <dd className="mt-1 text-xs text-muted-foreground">{stats.closed ? '청산 ' + stats.closed + '건 중 ' + stats.wins + '승' : '청산 거래 없음'}</dd>}
      </div>)}
    </dl>
    <p className="px-4 pb-4 text-xs text-muted-foreground leading-relaxed">수익률에는 현금과 보유 주식의 평가액, 체결 비용을 반영합니다. 당일 매수분은 첫 종가 확정 전까지 시가로 평가합니다. 승률은 전량 매도한 거래 중 순이익을 낸 비율입니다.</p>
  </section>;
}

function FillSummary({ fill, market }: { fill: PaperFill; market: Market }) {
  return <div className="rounded-lg bg-muted/50 p-3 text-sm space-y-1">
    <div className="flex items-center justify-between gap-2"><b>{fill.symbol}</b>
      <span className="text-xs text-emerald-700 dark:text-emerald-400">모의 {fill.side} 완료</span></div>
    <p>{fill.quantity}주 × {marketMoney(fill.price, market)}</p>
    <p className="text-xs text-muted-foreground">{fill.reason}</p>
  </div>;
}

function StockHeading({ item }: { item: Instrument }) {
  return <div className="flex flex-wrap items-center justify-between gap-2">
    <div><h3 className="text-lg font-semibold">{item.name}</h3>
      <p className="text-xs text-muted-foreground">{item.symbol} · {item.exchange}</p></div>
    <NaverChartBadge stock={item} />
  </div>;
}

function ReclaimChart({ item, preview }: { item: Reclaim; preview?: Preview }) {
  const { pattern: p, market } = item;
  return <>
    <StockHeading item={item} />
    <div className="rounded-lg bg-muted/60 px-3 py-2 text-sm space-y-1.5">
      <div className="flex flex-wrap gap-x-3 justify-between font-semibold">
        <span>{item.breakout} 재돌파</span>
        <span>돌파 시 이격 {pct(p.breakout_distance ?? item.ma90_distance)}</span>
      </div>
      <p className="text-xs">첫 돌파 {p.first_breakout_date} → 이탈 {p.lost_date}</p>
      <p className="text-xs">전저점 {p.low_date} · {marketMoney(p.low_price, market)}</p>
      <p className="text-xs">이탈 후 최저 종가 {p.base_low_date} · {marketMoney(p.base_low, market)}</p>
      <p className="text-xs text-muted-foreground">이탈 후 {p.base_sessions}거래일 · 고점 대비 저점 {pct(p.decline_percent)} · 90일선 {marketMoney(p.ma90, market)}</p>
    </div>
    <CandleChart item={item} {...(preview ?? { bars: [] })} marker={{ date: item.breakout, label: '재돌파' }} />
  </>;
}

function WatchList({ items, day }: { items: Reclaim[]; day: string }) {
  const previews = useChartPreviews(items, day);
  return <div className="grid gap-4 @3xl:grid-cols-2 @5xl:grid-cols-3 @7xl:grid-cols-4">
    {items.map(item => <article key={item.id} className="space-panel @container/pick min-w-0 space-y-3 p-4">
      <ReclaimChart item={item} preview={previews.get(item.id)} />
      <div className="flex flex-wrap justify-between gap-2 text-xs">
        <span>종가 {marketMoney(item.close_price, item.market)}</span>
        <span className="text-muted-foreground">{item.pattern.breakout_distance > 5 + 1e-9 ? '이격 5% 초과' : item.pattern.sessions_since_breakout ? '지난 신호' : '관찰 중'}</span>
      </div>
    </article>)}
  </div>;
}

function Position({ row, preview, onSell, wait, automatic }: {
  row: Holding; automatic: boolean; preview?: Preview; onSell: () => void; wait: boolean;
}) {
  const gain = row.close ? (row.close / row.price - 1) * 100 : null;
  return <article className="@container/pick min-w-0 space-y-3 text-sm">
    <StockHeading item={row} />
    {row.sell && <div className="rounded-lg bg-blue-500/10 px-3 py-2 text-blue-700 dark:text-blue-300">
      <b>{row.sell.reason} · {row.sell.quantity}주</b><p className="text-xs">{row.sell.date} 종가 기준</p>
    </div>}
    <div className="flex flex-wrap justify-between gap-2">
      <span>{row.bought} 매수 · {row.age}거래일째</span>
      <strong>{row.quantity}주 {row.partial && '· 절반 익절 완료'}</strong>
    </div>
    {preview && <CandleChart item={row} {...preview} marker={{ date: row.bought, label: '매수' }} />}
    <div className="flex flex-wrap justify-between gap-2">
      <span>매수가 {marketMoney(row.price, row.market)}</span>
      {row.close && gain !== null && <strong className={gain >= 0 ? 'text-rose-600 dark:text-rose-400' : 'text-blue-600 dark:text-blue-400'}>
        {marketMoney(row.close, row.market)} · {pct(gain)}</strong>}
    </div>
    {!!row.missing && <p className="text-amber-700 dark:text-amber-300">미확정 일봉 {row.missing}건 · 해당 기간 매도 판단이 누락될 수 있습니다.</p>}
    {automatic ? row.sell && <p className="text-center text-sm font-medium">{wait ? '다음 개장 시 자동 모의매도 예정' : '시가 확인 중'}</p> :
    <Button className="w-full" variant={row.sell ? 'default' : 'outline'} disabled={wait} onClick={onSell}>
      {wait ? '개장 후 체결 기록 가능' : row.sell ? '매도 체결 기록' : '전량 매도 기록'}
    </Button>}
  </article>;
}

function Board({ account: a, act }: { account: Account; act: (action: Action) => void }) {
  const { market, buy, holdings, paper, watch = [] } = a;
  const [showWatch, setShowWatch] = useState(false);
  const filled = paper?.outcome?.fills ?? [];
  const bought = filled.find(f => f.side === '매수');
  const sold = filled.filter(f => f.side === '매도');
  const sells = holdings.filter(h => h.sell);
  const hold = holdings.filter(h => !h.sell);
  const previews = useChartPreviews(buy ? [buy, ...holdings] : holdings, a.day);
  const beforeOpen = a.target !== a.last_open;
  const position = (row: Holding) => <Position key={row.position_id} automatic={!!paper} row={row} preview={previews.get(row.id)}
    wait={beforeOpen && row.sell?.date === a.day} onSell={() => act({ type: 'sell', item: row })} />;
  return <>
    {paper && <Performance stats={paper} />}
    {!!paper?.outcome?.skipped.length && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">미체결 · {paper.outcome.skipped.join(' · ')}</p>}
    <section className="space-panel text-sm">
      <div className="flex flex-wrap justify-between items-center gap-3 border-b px-4 py-3">
        <p className="flex items-center gap-2"><CalendarDays className="size-4" />{paper?.signal_day ?? a.day} 종가 기준</p>
        <p className="font-semibold">{a.target} 시가 기준 · {marketName(market)} 현지</p>
      </div>
      <dl className="grid grid-cols-2 gap-4 p-4 @2xl:grid-cols-4">
        {[
          ['남은 현금', marketMoney(a.cash, 'KR')], ['종목당 매수 한도', marketMoney(a.budget, 'KR')],
          ['보유 종목', holdings.length + ' / 3종목'], [Number(a.target.slice(5, 7)) + '월 매수', a.month_count + ' / 2회'],
        ].map(([key, value]) => <div key={key}><dt className="text-muted-foreground text-xs">{key}</dt>
          <dd className="mt-1 font-semibold text-base sm:text-lg">{value}</dd></div>)}
      </dl>
      <div className="flex flex-wrap gap-x-5 gap-y-2 border-t px-4 py-3 text-xs">
        {Object.entries(a.trends).map(([code, t]) => <div key={code} className="flex items-center gap-2 flex-wrap">
          <b>{boardNames[code]}</b>
          <span className={!t || t.blocked ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-400'}>
            {!t ? '지수 미확인 · 매수 보류' : t.blocked ? '하락 추세 · 매수 중단' : '매수 허용'}
          </span>
          {t && <span className="text-muted-foreground">종가 {t.close.toFixed(2)} · 20일선 {t.ma20.toFixed(2)} · 5일 전 {t.prior_ma20.toFixed(2)}</span>}
        </div>)}
      </div>
    </section>
    <div className="grid gap-4 @3xl:grid-cols-2">
      <section className="space-panel min-w-0 p-4 @container/pick space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><ArrowUpRight className="text-rose-500" />오늘 매수 <span className="text-rose-500">{buy || bought ? 1 : 0}</span></h2>
        {bought ? <FillSummary fill={bought} market={market} /> : buy ? <>
          <ReclaimChart item={buy} preview={previews.get(buy.id)} />
          <div className="flex flex-wrap justify-between gap-2 text-sm"><span>종가 {marketMoney(buy.close_price, market)}</span><b>종가 기준 최대 {buy.quantity}주</b></div>
          {paper ? <p className="text-center text-sm font-medium">{beforeOpen ? '다음 개장 시 자동 모의매수 예정' : '시가 확인 중'}</p> :
          <Button className="w-full" disabled={beforeOpen || holdings.length >= 3} onClick={() => act({ type: 'buy', item: buy })}>
            {holdings.length >= 3 ? '전량 매도 기록 후 매수 가능' : beforeOpen ? '개장 후 체결 기록 가능' : '매수 체결 기록'}
          </Button>}
        </> : <p className="py-10 text-center text-sm text-muted-foreground">{a.reason || '체결된 매수가 없습니다.'}</p>}
        {!!a.missing && <p className="text-xs text-amber-700 dark:text-amber-300">일봉 검증을 통과하지 못한 {a.missing}종목은 제외했습니다.</p>}
      </section>
      <section className="space-panel min-w-0 p-4 space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><ArrowDownRight className="text-blue-500" />오늘 매도 <span className="text-blue-500">{sells.length + sold.length}</span></h2>
        {sold.map(fill => <FillSummary key={fill.symbol} fill={fill} market={market} />)}
        {sold.length ? null : sells.length ? sells.map(position) : paper ?
          <p className="py-10 text-center text-sm text-muted-foreground">{!paper.signal_day ? '장 마감 분석을 기다리고 있습니다.' : holdings.some(h => h.missing) ? '일봉 확정 대기 중입니다.' : holdings.length ? '매도 조건에 해당하는 종목이 없습니다.' : '보유 중인 종목이 없습니다.'}</p> : <div className="py-10 text-center text-sm text-muted-foreground space-y-3">
          {holdings.length ? <p>{holdings.some(h => h.missing) ? '미확정 일봉을 확인해 주세요.' : '오늘 매도 조건에 해당하는 종목이 없습니다.'}</p> :
            <><p>매수 내역을 등록하면 매도 시점과 수량을 알려드립니다.</p>
              <Button variant="outline" size="sm" onClick={() => act({ type: 'buy' })}><Plus />기존 보유 등록</Button></>}
        </div>}
      </section>
    </div>
    {!!(paper ? hold.length : holdings.length) && <section className="space-y-3">
      <div className="flex items-center justify-between gap-2"><h2 className="font-semibold text-lg">{paper ? '보유 종목' : '계속 보유'} {hold.length}</h2>
        {!paper && <Button size="sm" variant="outline" onClick={() => act({ type: 'buy' })}><Plus />기존 보유 등록</Button>}</div>
      <div className="grid gap-4 @3xl:grid-cols-2 @5xl:grid-cols-3">{hold.map(row => <div key={row.id} className="space-panel p-4">{position(row)}</div>)}</div>
    </section>}
    <details className="space-panel p-4 text-sm">
      <summary className="cursor-pointer font-semibold">{paper ? '모의매매 내역' : '체결 내역'} · {a.history.length}건</summary>
      {!a.history.length && <p className="mt-3 text-muted-foreground">기록한 체결이 없습니다.</p>}
      {a.history.map(row => <div key={row.position_id} className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <div><strong>{row.symbol} · {row.bought} 매수 {row.quantity}주 × {marketMoney(row.price, market)}</strong>
          {row.partial && <p>{row.partial} 절반 익절 {Math.floor(row.quantity / 2)}주 × {marketMoney(row.partial_price!, market)}</p>}
          {row.closed && <p>{row.closed} 전량 매도 {row.quantity - (row.partial ? Math.floor(row.quantity / 2) : 0)}주 × {marketMoney(row.close_price!, market)}</p>}</div>
        {paper ? <div className="text-right">
          {row.profit != null && row.return_pct != null ? <><b>{marketMoney(row.profit, 'KR')} · {pct(row.return_pct)}</b><p className="text-xs text-muted-foreground">{row.reason}</p></> : '보유 중'}
        </div> : <Button variant="outline" size="sm" onClick={() => act({ type: 'undo', item: row })}>최근 기록 취소</Button>}
      </div>)}
    </details>
    {!!watch.length && <details className="space-panel p-4 text-sm" onToggle={e => setShowWatch(e.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">재돌파 관찰 · {watch.length}종목</summary>
      <p className="my-3 text-muted-foreground">최근 5거래일 안에 재돌파한 종목 중 오늘 매수에 선정되지 않은 종목입니다. 이격 5% 초과 종목과 매수 한도·지수 조건으로 보류된 종목도 포함합니다.</p>
      {showWatch && <WatchList items={watch} day={paper?.signal_day ?? a.day} />}
    </details>}
    <details className="space-panel p-4 text-sm">
      <summary className="cursor-pointer font-semibold">A안 매매 기준</summary>
      <div className="mt-3 space-y-2 leading-relaxed text-muted-foreground">
        <p>최대 252거래일 고점에서 30% 이상 하락한 뒤 90일선을 처음 상향 돌파하고, 다시 이탈한 뒤 첫 돌파 전 저점보다 높은 저점을 만들고 재돌파한 종목을 찾습니다. 저점은 종가 기준이며 횡보 기간, 변동 폭, 파동 수에는 제한이 없습니다.</p>
        <p>재돌파 당일 종가가 90일선 위 5% 이내인 종목 중 20일 평균 거래대금이 가장 큰 종목을 다음 거래일 시가에 모의매수합니다. 지난 신호는 5거래일 동안 관찰만 합니다.</p>
        <p>지수가 20일선 아래이고 20일선이 5거래일 전보다 낮으면 신규 매수를 중단합니다. 다음 시가에서 90일선을 다시 확인하지 않습니다.</p>
        <p>시장별 1억 원으로 시작합니다. 하루 1종목, 월 2회, 매수 간격 10거래일, 최대 3종목, 종목당 3천만 원 한도입니다.</p>
        <p>종가가 매수가 대비 −5% 이하면 전량 매도합니다. 매수일 포함 20거래일째 +20% 미만이면 전량, +20% 이상이면 절반을 매도합니다. 홀수 수량은 내림하고 남은 주식은 최대 60거래일까지 보유합니다.</p>
        <p>체결가 기준으로 매수·매도 수수료 각 0.1%, {market === 'KR' ? '매도세 0.2%' : '고정 환율 1달러당 1,400원'}을 가정합니다. 보유 카드의 가격 등락률은 비용 차감 전입니다.</p>
      </div>
    </details>
  </>;
}

export default function TradingPage() {
  const [market, setMarket] = useState<Market>('US');
  const [automatic, setAutomatic] = useState(true);
  const [action, setAction] = useState<Action | null>(null);
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['auto-trading', user?.id, market, automatic], enabled: !!user,
    queryFn: async ({ signal }) => (await api.get<Account>(automatic ? '/api/trading/paper' : '/api/trading', { params: { market }, signal })).data,
    refetchInterval: action ? false : 60000, refetchOnWindowFocus: !action, staleTime: 0, retry: 1,
  });
  return <AppLayout fullWidth market={market}>
    <div className="@container space-y-5 tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="space-page-title flex items-center gap-2"><Bot />자동매매 <span className="rounded-md bg-muted px-2 py-1 text-sm">A안</span></h1>
          <p className="mt-2 text-sm text-muted-foreground">{automatic ? '이전 저점보다 높은 저점을 만든 뒤 90일선을 재돌파한 종목을 장 마감 후 확인하고 다음 거래일 시가에 모의체결합니다.' : '직접 입력한 내역입니다. 자동 모의계좌와 별도로 관리됩니다.'} 실제 주문은 전송하지 않습니다.</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 bg-muted rounded-lg p-1">{[true, false].map(mode =>
            <Button key={String(mode)} variant={mode === automatic ? 'outline' : 'ghost'} size="sm" aria-pressed={mode === automatic} onClick={() => setAutomatic(mode)}>{mode ? '자동 모의매매' : '수동 기록'}</Button>)}</div>
          <div className="flex gap-1 bg-muted rounded-lg p-1">{(['US', 'KR'] as const).map(m =>
            <Button key={m} variant={m === market ? 'outline' : 'ghost'} size="sm" aria-pressed={m === market} onClick={() => setMarket(m)}>{marketName(m)} 주식</Button>)}</div>
          <Button variant="outline" size="icon" aria-label="새로고침" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw className={query.isFetching ? 'animate-spin' : ''} /></Button>
        </div>
      </div>
      {query.isError ? <p role="alert">최신 신호를 불러오지 못했습니다. 새로고침해 주세요.</p> : !query.data ? <p role="status">매매 신호 확인 중…</p> :
        <Board account={query.data} act={setAction} />}
      {action && query.data && <FillDialog action={action} account={query.data} close={() => setAction(null)} saved={async () => { await query.refetch(); }} />}
    </div>
  </AppLayout>;
}
