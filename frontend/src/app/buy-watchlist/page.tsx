'use client';

import StockTagButtons from '@/components/StockTagButtons';
import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { LayoutGrid, List, ListChecks, RefreshCw, Search } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import CandleChart from '@/components/CandleChart';
import NaverChartBadge from '@/components/NaverChartBadge';
import { StockHeading, ReclaimDetails } from '@/components/ReclaimChart';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useChartPreviews, type Preview } from '@/hooks/useChartPreviews';
import { bySignal, reclaimMilestones, watchRows, type WatchRow } from '@/lib/buyWatchlist';
import { marketMoney, marketName, type Market } from '@/lib/market';
import { tradingQuery } from '@/lib/tradingQuery';

const markets = ['US', 'KR'] as const;
const pct = (n: number) => (n > 0 ? '+' : '') + n.toFixed(2) + '%';
const columns = 'gap-x-3 gap-y-2 items-center grid-cols-3 @4xl:grid-cols-[minmax(8rem,1fr)_6rem_5rem_5rem_5rem_6.5rem_6.5rem] @5xl:grid-cols-[minmax(9rem,1fr)_6rem_4.5rem_5rem_6rem_5rem_5rem_6.5rem_6.5rem]';

function chartStock({ item }: WatchRow) {
  return { id: item.id, symbol: item.symbol, market: item.market, chartStart: item.pattern.low_date };
}

function Status({ row }: { row: WatchRow }) {
  const color = row.scheduled ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
    : row.item.pattern.sessions_since_breakout ? 'bg-muted text-muted-foreground'
    : 'bg-amber-500/10 text-amber-800 dark:text-amber-300';
  return <span className={'inline-block whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium ' + color}>{row.status}</span>;
}

function WatchItem({ row, preview, gallery }: { row: WatchRow; preview?: Preview; gallery: boolean }) {
  const { item } = row;
  const p = item.pattern;
  const price = marketMoney(item.close_price, item.market);
  const age = p.sessions_since_breakout ? p.sessions_since_breakout + '거래일 전' : '신규';
  const chart = <CandleChart item={item} {...(preview ?? { bars: [] })} milestones={reclaimMilestones(item)} compact={!gallery}>
    <ReclaimDetails item={item} />
    <StockTagButtons stockId={item.id} name={item.name} />
  </CandleChart>;
  if (gallery) return <article className="space-panel @container/pick min-w-0 space-y-3 p-4">
    <div className="flex items-center justify-between text-xs">
      <span>{marketName(item.market)} · {age}</span><Status row={row} />
    </div>
    <StockHeading item={item} />
    {chart}
    <div className="rounded-lg bg-muted/60 px-3 py-2 text-xs space-y-1.5">
      <div className="flex flex-wrap justify-between gap-1 font-medium">
        <span>전저점 {marketMoney(p.low_price, item.market)}</span>
        <span>이탈 후 최저 종가 {marketMoney(p.base_low, item.market)} · {p.base_low_date}</span>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground">
        <span>고점 대비 저점 {pct(p.decline_percent)}</span><span>이탈 후 {p.base_sessions}거래일</span>
        <span>돌파 이격 {pct(p.breakout_distance)}</span><span>90일선 {marketMoney(p.ma90, item.market)}</span>
        {p.last_above_ma200_date && <span className="text-orange-700 dark:text-orange-400">최근 200일선 상회일 {p.last_above_ma200_date}</span>}
      </div>
    </div>
    <div className="flex flex-wrap justify-between gap-1 text-sm"><b>종가 {price}</b>현재 이격 {pct(item.ma90_distance)}</div>
    <StockTagButtons stockId={item.id} name={item.name} />
  </article>;
  return <article className={columns + ' grid px-3 py-3 text-right text-sm hover:bg-muted/30 @4xl:py-2'}>
    <div className="col-span-2 min-w-0 text-left @4xl:col-span-1">
      <h2 className="truncate font-semibold" title={item.name}>{item.name}</h2>
      <span className="text-xs text-muted-foreground">{marketName(item.market)} · {item.symbol}</span>
      <span className="hidden text-xs @4xl:block @5xl:hidden">{price}</span>
    </div>
    <div className="@container/pick justify-self-end w-full max-w-28">
      {chart}
    </div>
    <div className="text-left @4xl:text-right">
      <time dateTime={item.breakout}>{item.breakout.slice(5).replace('-', '/')}</time>
      <div className={p.sessions_since_breakout ? 'text-xs text-muted-foreground' : 'text-xs font-semibold text-emerald-700 dark:text-emerald-400'}>{age}</div>
    </div>
    <div className="hidden @5xl:block">{p.base_sessions}거래일</div>
    <div className="hidden @5xl:block">{price}</div>
    <div className={p.breakout_distance > 5 + 1e-9 ? 'text-amber-700 dark:text-amber-400' : ''}>
      <div className="text-xs text-muted-foreground @4xl:hidden">돌파 이격</div>{pct(p.breakout_distance)}
    </div>
    <div className="font-medium">
      <div className="text-xs font-normal text-muted-foreground @4xl:hidden">현재 이격</div>{pct(item.ma90_distance)}
    </div>
    <div className="col-span-2 flex flex-wrap items-center gap-3 text-left @4xl:col-span-1 @4xl:justify-center">
      <Status row={row} /><span className="@4xl:hidden">{price}</span>
    </div>
    <div className="justify-self-end"><NaverChartBadge stock={item} /></div>
    <StockTagButtons stockId={item.id} name={item.name} className="col-span-full" />
  </article>;
}

export default function BuyWatchlist() {
  const { user } = useAuth();
  const [market, setMarket] = useState<Market | 'all'>('all');
  const [scope, setScope] = useState('all');
  const [search, setSearch] = useState('');
  const [gallery, setGallery] = useState(true);
  const queries = useQueries({ queries: markets.map(m => tradingQuery(user?.id, m, true)) });
  const [us, kr] = queries.map(q => q.isError ? undefined : q.data);
  const groups = { US: watchRows(us), KR: watchRows(kr) };
  const charts = {
    US: useChartPreviews(groups.US.map(chartStock), us?.paper?.signal_day ?? us?.day),
    KR: useChartPreviews(groups.KR.map(chartStock), kr?.paper?.signal_day ?? kr?.day),
  };
  const all = [...groups.US, ...groups.KR];
  const selected = market === 'all' ? all : groups[market];
  const keyword = search.trim().toLowerCase();
  const rows = selected.filter(({ item, scheduled }) =>
    (scope === 'all' || (scope === 'new' ? !item.pattern.sessions_since_breakout : scheduled))
    && (item.name.toLowerCase().includes(keyword) || item.symbol.toLowerCase().includes(keyword))
  ).sort(bySignal);
  const pending = queries.some((q, i) => q.isPending && (market === 'all' || markets[i] === market));
  const failed = queries.some((q, i) => q.isError && (market === 'all' || markets[i] === market));
  const fetching = queries.some(q => q.isFetching);

  return <AppLayout fullWidth>
    <div className="@container space-y-4 tabular-nums">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="space-page-title flex items-center gap-2"><ListChecks />매수 대기</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">전저점을 지키고 최근 5거래일 내에 90일선을 재돌파한 종목 중, 차트에 보이는 기간에 종가가 하루라도 200일선을 넘은 종목만 표시합니다. 모의매수는 재돌파 당일 종가가 90일선 위 5% 이내일 때만 검토합니다.</p>
        </div>
        <Button variant="outline" size="icon" aria-label="새로고침" disabled={fetching} onClick={() => queries.forEach(q => void q.refetch())}>
          <RefreshCw className={fetching ? 'animate-spin' : ''} />
        </Button>
      </header>
      <div className="grid gap-3 @2xl:grid-cols-2">
        {queries.map((q, i) => {
          const m = markets[i], a = q.data;
          return <section key={m} className="space-panel space-y-2 p-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">{marketName(m)} 주식</h2>
              {a?.paper?.signal_day && !q.isError && <span className="text-xs text-muted-foreground">{a.paper.signal_day} 종가 기준</span>}
            </div>
            {q.isError ? <div role="alert">목록을 불러오지 못했습니다. <button className="underline" onClick={() => q.refetch()}>다시 시도</button></div>
              : !a ? <p role="status">조회 중…</p> : <>
                <div className="flex flex-wrap items-baseline gap-x-4">
                  <b className="text-xl">{groups[m].length}종목</b>
                  <span>신규 <b>{groups[m].filter(r => !r.item.pattern.sessions_since_breakout).length}</b></span>
                  <span>모의매수 예정 <b>{a.buy ? 1 : 0}</b></span>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">{a.buy ? a.buy.name + ' · ' + a.target + (a.target === a.last_open ? ' 시가 확인 중' : ' 시가에 모의매수 예정') : a.reason ?? '현재 모의매수 예정 종목이 없습니다.'}</p>
              </>}
          </section>;
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <div className="flex rounded-lg bg-muted p-1">
          {(['all', ...markets] as const).map(m => <Button key={m} size="sm" variant={market === m ? 'outline' : 'ghost'} aria-pressed={market === m} onClick={() => setMarket(m)}>
            {m === 'all' ? '전체' : marketName(m)}
          </Button>)}
        </div>
        <select aria-label="신호 필터" className="h-9 rounded-lg border bg-background px-2" value={scope} onChange={e => setScope(e.target.value)}>
          <option value="all">모든 신호</option><option value="new">신규 재돌파</option><option value="planned">모의매수 예정</option>
        </select>
        <label className="flex h-9 min-w-36 flex-1 items-center gap-2 rounded-lg border px-3 @3xl:max-w-64">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input type="search" aria-label="종목명 또는 코드" placeholder="종목명 또는 코드" className="w-full min-w-0" value={search} onChange={e => setSearch(e.target.value)} />
        </label>
        <span aria-live="polite" className="ml-auto text-xs text-muted-foreground">{rows.length}종목</span>
        <div className="flex rounded-lg bg-muted p-1">
          {[false, true].map(grid => <Button key={String(grid)} variant={gallery === grid ? 'outline' : 'ghost'} size="sm" aria-label={grid ? '차트 보기' : '목록 보기'} aria-pressed={gallery === grid} onClick={() => setGallery(grid)}>
            {grid ? <LayoutGrid /> : <List />}
          </Button>)}
        </div>
      </div>
      {!rows.length ? <p className="space-panel p-8 text-center text-sm text-muted-foreground" role="status">
        {pending ? '신호 확인 중…' : failed ? '시장별 조회 상태를 확인해 주세요.' : '조건에 맞는 종목이 없습니다.'}
      </p> : <div className={gallery ? 'stock-gallery' : 'space-panel divide-y overflow-hidden'}>
        {!gallery && <div aria-hidden="true" className={columns + ' hidden bg-muted/50 px-3 py-2.5 text-right text-xs text-muted-foreground @4xl:grid'}>
          <span className="text-left">종목</span><span className="text-center">일봉</span><span>재돌파</span>
          <span className="hidden @5xl:block">이탈 기간</span><span className="hidden @5xl:block">종가</span>
          <span>돌파 이격</span><span>현재 이격</span><span className="text-center">상태</span><span className="text-center">외부 차트</span>
        </div>}
        {rows.map(row => <WatchItem key={row.item.id} row={row} gallery={gallery} preview={charts[row.item.market].get(row.item.id)} />)}
      </div>}
    </div>
  </AppLayout>;
}
