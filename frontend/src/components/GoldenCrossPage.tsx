'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { TrendingUp } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import CandleChart from '@/components/CandleChart';
import NaverChartBadge from '@/components/NaverChartBadge';
import StockListFilter from '@/components/StockListFilter';
import StockTagButtons from '@/components/StockTagButtons';
import ScrollToTopButton from '@/components/atoms/ScrollToTopButton';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useChartPreviews, type Preview } from '@/hooks/useChartPreviews';
import { apiFetch, API_BASE_URL } from '@/lib/http';
import { marketMoney, marketName, type Market } from '@/lib/market';
import type { Instrument } from '@/lib/trading';

type Cross = Instrument & {
  kind: 'confirmed' | 'projected';
  event_date: string;
  offset: number;
  ma90: number;
  ma200: number;
  gap_pct: number;
};

type Scan = {
  session_date: string;
  target_count: number;
  evaluated_count: number;
  hidden_count: number;
  items: Cross[];
};

const filters = [
  ['all', '전체'], ['confirmed', '최근 5거래일 돌파'], ['projected', '향후 5거래일 예상'],
] as const;

function CrossCard({ item, preview }: { item: Cross; preview?: Preview }) {
  const confirmed = item.kind === 'confirmed';
  const timing = !confirmed ? item.offset + '거래일 후' : item.offset === 0 ? '기준일' : -item.offset + '거래일 전';
  const href = '/signals/' + (item.market === 'KR' ? 'kr/' : '') + item.id;
  const details = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className={confirmed
          ? 'rounded-md bg-emerald-500/10 px-2 py-1 font-semibold text-emerald-700 dark:text-emerald-400'
          : 'rounded-md bg-amber-500/10 px-2 py-1 font-semibold text-amber-800 dark:text-amber-300'}>
          {confirmed ? '돌파 확인' : '돌파 예상'}
        </span>
        <span><time dateTime={item.event_date}>{item.event_date}</time> · {timing}</span>
      </div>
      <dl className="flex flex-wrap justify-between gap-2 text-sm font-medium">
        <div><dt className="text-xs text-violet-600 dark:text-violet-400">90일선</dt><dd>{marketMoney(item.ma90, item.market)}</dd></div>
        <div><dt className="text-xs text-orange-600 dark:text-orange-400">200일선</dt><dd>{marketMoney(item.ma200, item.market)}</dd></div>
        <div className="text-right"><dt className="text-xs text-muted-foreground">두 선의 이격률</dt>
          <dd>{item.gap_pct > 0 ? '+' : ''}{item.gap_pct.toFixed(2)}%</dd></div>
      </dl>
      {confirmed && item.gap_pct <= 0 && <p className="text-xs text-muted-foreground">돌파 후 90일선이 다시 200일선 이하로 내려왔습니다.</p>}
      <div className="border-t pt-3"><StockTagButtons stockId={item.id} name={item.name} /></div>
    </div>
  );
  return (
    <article className="space-panel @container/pick min-w-0 space-y-3 p-4 tabular-nums">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate font-semibold" title={item.name}><Link href={href} className="hover:underline">{item.name}</Link></h2>
          <p className="truncate text-xs text-muted-foreground">{item.symbol} · {item.exchange ?? marketName(item.market)}</p>
        </div>
        <NaverChartBadge stock={item} inHeader />
      </div>
      <CandleChart item={item} {...(preview ?? { bars: [] })}
        marker={confirmed ? { date: item.event_date, label: '돌파', valueKey: 'ma90' } : undefined}>
        {details}
      </CandleChart>
      {details}
    </article>
  );
}

export default function GoldenCrossPage({ market }: { market: Market }) {
  const { user } = useAuth();
  const [scope, setScope] = useState<'all' | Cross['kind']>('all');
  const [search, setSearch] = useState('');
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['stocks', 'golden-cross', market, user?.id],
    enabled: !!user,
    queryFn: async ({ signal }): Promise<Scan> => {
      const res = await apiFetch(API_BASE_URL + '/api/golden-cross?market=' + market, { signal });
      if (!res.ok) throw new Error('골든크로스 조회 실패');
      return res.json();
    },
    refetchInterval: 300000,
  });
  const keyword = search.trim().toLowerCase();
  const matches = (data?.items ?? []).filter(item =>
    item.name.toLowerCase().includes(keyword) || item.symbol.toLowerCase().includes(keyword));
  const items = matches.filter(item => scope === 'all' || item.kind === scope);
  const charts = useChartPreviews(items, data?.session_date);

  return (
    <AppLayout market={market} fullWidth>
      <div className="@container space-y-5">
        <header className="space-y-2">
          <h1 className="space-page-title flex items-center gap-2"><TrendingUp />{marketName(market)} 골든크로스</h1>
          <p className="text-sm text-muted-foreground">최근 5거래일 동안 90일선이 200일선을 상향 돌파했거나, 앞으로 5거래일 안에 돌파할 것으로 예상되는 종목입니다.</p>
          <p className="text-sm text-muted-foreground">예상일은 매일 기준일 종가로 마감한다고 가정해 계산합니다. 실제 주가에 따라 달라질 수 있습니다.</p>
        </header>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="돌파 시점">
            {filters.map(([value, label]) => (
              <Button key={value} size="sm" variant={scope === value ? 'default' : 'outline'}
                aria-pressed={scope === value} onClick={() => setScope(value)}>
                {label}{data && <span className="tabular-nums">{value === 'all' ? matches.length : matches.filter(item => item.kind === value).length}</span>}
              </Button>
            ))}
          </div>
          <StockListFilter value={search} onChange={setSearch} />
        </div>
        {data && <p className="text-xs text-muted-foreground">
          기준일 {data.session_date} · 자동 수집 {data.target_count}개 중 {data.evaluated_count}개 분석
          {data.hidden_count > 0 && ' · 내 태그로 ' + data.hidden_count + '개 숨김'}
        </p>}
        {isPending ? <p className="py-16 text-center text-muted-foreground">확정 일봉으로 두 이동평균선을 비교하고 있습니다.</p>
          : isError ? <div role="alert" className="space-y-3 py-16 text-center">
            <p>골든크로스 목록을 불러오지 못했습니다.</p>
            <Button variant="outline" onClick={() => refetch()}>다시 시도</Button>
          </div>
          : items.length ? <div className="stock-gallery">
            {items.map(item => <CrossCard key={item.id} item={item} preview={charts.get(item.id)} />)}
          </div> : <p className="space-panel py-16 text-center text-sm text-muted-foreground">
            {!data.evaluated_count ? '분석할 수 있는 확정 일봉이 아직 없습니다.' : keyword ? '검색 결과가 없습니다.' : '조건에 맞는 종목이 없습니다.'}
          </p>}
      </div>
      <ScrollToTopButton />
      <Toaster position="top-center" />
    </AppLayout>
  );
}
