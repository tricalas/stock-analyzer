import StockTagButtons from '@/components/StockTagButtons';
import NaverChartBadge from './NaverChartBadge';
import { stockApi, type WeeklyPick, type WeeklyReport } from '@/lib/api';
import { useQuery } from '@tanstack/react-query';
import type { Market } from '@/lib/market';
import { marketMoney } from '@/lib/market';
import { horizons, periodResult, summarizePicks } from '@/lib/weeklyPerformance';

function ReturnValue({ value, pending }: { value?: number | null; pending?: boolean }) {
  if (value == null) return <span className="text-xs font-normal text-muted-foreground">{pending ? '집계 전' : '자료 부족'}</span>;
  return <span className={value > 0 ? 'text-rose-600 dark:text-rose-400' : value < 0 ? 'text-blue-600 dark:text-blue-400' : ''}>
    {value > 0 && '+'}{value.toFixed(2)}%
  </span>;
}

export function WeeklyOverview({ market, reports, search, week, selectWeek }: {
  market: Market; reports: WeeklyReport[]; search: string; week: string; selectWeek: (date: string) => void;
}) {
  const latest = reports[0]?.week_end;
  const query = useQuery({
    queryKey: ['weekly-performance', market, latest, search],
    queryFn: () => stockApi.getWeeklyAverages(market, search),
    enabled: reports.length > 1,
    refetchInterval: 60000,
  });
  if (reports.length < 2) return null;
  const rows = query.data?.weeks ?? [];
  const reconstructed = reports.slice(1, 13).some(r => r.parameters?.reconstructed);
  function openWeek(date: string) {
    selectWeek(date);
    const details = document.getElementById('weekly-details');
    if (details?.previousElementSibling && details.getBoundingClientRect().top > details.previousElementSibling.getBoundingClientRect().top + 5) {
      details.scrollIntoView({ block: 'start' });
    }
  }
  return (
    <section className="space-y-3 min-w-0 @container">
      <h2 className="font-semibold">지난 12주 평균 수익률</h2>
      {query.isLoading ? <p className="text-sm">성과를 불러오는 중…</p> : query.isError ? (
        <button className="text-sm underline" onClick={() => query.refetch()}>과거 성과 다시 불러오기</button>
      ) : (
        <div className="space-panel divide-y overflow-hidden text-right text-xs @min-[400px]:text-sm tabular-nums">
          <div className="grid grid-cols-[1.25fr_0.65fr_repeat(3,1fr)] px-2 @min-[400px]:px-3 py-2 text-muted-foreground bg-muted/40 text-xs">
            <span className="text-left">추천 주</span><span>종목</span>
            {horizons.map(n => <span key={n}>{n}주 후</span>)}
          </div>
          {rows.map(row => {
            const report = reports.find(r => r.week_end === row.week_end);
            const date = report?.week_start ?? row.week_end;
            return (
              <button key={row.week_end} aria-pressed={row.week_end === week} aria-label={date + ' 주 종목별 성과'}
                onClick={() => openWeek(row.week_end)}
                className="grid w-full grid-cols-[1.25fr_0.65fr_repeat(3,1fr)] items-center px-2 @min-[400px]:px-3 py-2 text-right hover:bg-muted aria-pressed:bg-violet-500/10 focus-visible:outline-offset-[-2px]">
                <span className="text-left font-medium"><span className="hidden @min-[400px]:inline">{date.slice(0,5)}</span>{date.slice(5)}</span>
                <span className="text-muted-foreground">{row.count}</span>
                {row.returns.map(r => (
                  <span key={r.weeks} title={r.date + ' · ' + r.count + '종목 집계'}>
                    {r.percent == null ? <span className="text-muted-foreground" aria-label={r.status === 'pending' ? '집계 전' : '자료 부족'}>{r.status === 'pending' ? '—' : '·'}</span>
                      : <ReturnValue value={r.percent} />}
                  </span>
                ))}
              </button>
            );
          })}
        </div>
      )}
      <div className="text-xs leading-relaxed text-muted-foreground space-y-1">
        <p>추천 주를 누르면 종목별 성과를 볼 수 있습니다. ‘—’는 집계 전, ‘·’는 집계 가능한 종목이 없는 경우입니다.</p>
        {reconstructed && <p>과거 재구성 결과를 포함합니다. 당시 수집 목록이 없는 주는 재구성 시점의 목록을 사용했습니다.</p>}
      </div>
    </section>
  );
}

export default function WeeklyResults({ items, weekEnd }: { items: WeeklyPick[]; weekEnd: string }) {
  const { picks, summaries } = summarizePicks(items);
  if (!picks.length) return (
    <div className="space-panel p-8 text-center text-sm text-muted-foreground">표시할 추천 종목이 없습니다. 순위 밖 돌파 기록은 성과에서 제외됩니다.</div>
  );
  const sample = picks.find(item => item.performance)?.performance;
  if (!sample) return <p className="space-panel p-6 text-sm">추천 성과 데이터를 불러올 수 없습니다.</p>;
  const tracking = periodResult(sample, 12)?.status === 'pending';
  return (
    <section className="space-y-4 tabular-nums">
      <h2 className="font-semibold">{weekEnd} 기준 수익률 <span className="text-sm font-normal text-muted-foreground">· 현재 목록 {picks.length}종목</span></h2>
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        {summaries.map(s => (
          <div key={s.weeks} className="space-panel space-y-1 p-2 @md:p-5">
            <p className="text-sm font-medium">{s.weeks}주 후</p>
            <p className="text-xs text-muted-foreground">
              <span className="hidden @md:inline">{s.date}</span>
              <span className="@md:hidden">{s.date?.slice(5).replace('-', '/')}</span>
            </p>
            <p className="text-sm font-semibold @sm:text-base @md:text-2xl"><ReturnValue value={s.average} pending={s.pending} /></p>
            {s.count > 0 && <p className="text-xs text-muted-foreground">
              <span className="hidden @md:inline">{s.count}종목 중 {s.positive}종목 상승</span>
              <span className="@md:hidden">상승 {s.positive}/{s.count}</span>
            </p>}
          </div>
        ))}
      </div>
      <div className="space-panel divide-y text-sm">
        <div className="hidden @2xl:grid grid-cols-[2fr_repeat(4,1fr)] gap-2 p-4 text-right text-xs text-muted-foreground">
          <span className="text-left">종목 · 기준일 종가</span>
          {horizons.map(weeks => <span key={weeks}>{weeks}주 후</span>)}
          <span>최대 낙폭</span>
        </div>
        {picks.map(item => (
          <div key={item.stock_id} className="grid grid-cols-4 @2xl:grid-cols-[2fr_repeat(4,1fr)] gap-x-1 sm:gap-x-2 gap-y-3 items-center p-3 sm:p-4 text-right text-xs sm:text-sm">
            <div className="col-span-4 @2xl:col-span-1 text-left min-w-0">
              <p className="truncate font-medium" title={item.name}>{item.rank}. {item.name}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">{item.symbol} · {marketMoney(item.close_price, item.market)}</span>
                <NaverChartBadge stock={item} />
              </div>
            </div>
            {horizons.map(weeks => {
              const r = periodResult(item.performance, weeks);
              return <div key={weeks}>
                <span className="block text-muted-foreground @2xl:hidden mb-1">{weeks}주 후</span>
                <ReturnValue value={r?.percent} pending={r?.status === 'pending'} />
              </div>;
            })}
            <div>
              <span className="block text-muted-foreground @2xl:hidden mb-1">최대 낙폭</span>
              <ReturnValue value={item.performance?.max_drawdown} pending={item.performance?.drawdown_status === 'pending'} />
            </div>
            <div className="col-span-full"><StockTagButtons stockId={item.stock_id} name={item.name} archived={item.is_archived} /></div>
          </div>
        ))}
      </div>
      <div className="space-y-1 text-xs text-muted-foreground leading-relaxed">
        <p>{weekEnd} 종가 대비 각 주 마지막 거래일의 종가 수익률입니다. 배당·비용은 반영하지 않으며, 평균은 검색 및 개인 필터 적용 후 집계 가능한 종목에 같은 비중을 둡니다.</p>
        <p>최대 낙폭은 기준일 종가부터 {sample.through}까지 최대 12주간 각 종가가 이전 최고 종가에서 가장 크게 하락한 비율입니다. {tracking && '아직 12주가 지나지 않아 집계 중입니다.'}</p>
        <p>집계 전은 해당 기간이 지나지 않은 경우입니다. 가격 누락이나 검증 문제로 계산할 수 없는 값은 자료 부족으로 표시합니다.</p>
      </div>
    </section>
  );
}
