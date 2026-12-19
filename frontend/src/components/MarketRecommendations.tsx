'use client';

import { marketName, marketMoney, type Market } from '@/lib/market';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, BarChart3, CalendarDays, Star } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { stockApi, WeeklyPick } from '@/lib/api';
import { getNaverChartUrl } from '@/lib/naverStock';

const percent = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;

function elapsed(sessions: number) {
  return sessions === 0 ? '기준일 돌파' : `${sessions}거래일 경과`;
}

function Pick({ item }: { item: WeeklyPick }) {
  return (
    <article className="space-panel p-4 sm:p-5 space-y-4" aria-label={item.rank ? `${item.rank}위 ${item.name}` : item.name}>
      <div className="flex justify-between items-start gap-3">
        <div className="flex gap-3 min-w-0">
          {item.rank && <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted font-semibold tabular-nums">{item.rank}</span>}
          <div className="min-w-0 space-y-1">
            {item.is_archived ? <h3 className="font-semibold">{item.name}</h3> : <h3 className="font-semibold"><Link className="hover:underline" href={`/signals/${item.market === 'KR' ? 'kr/' : ''}${item.stock_id}`}>{item.name}</Link></h3>}
            <p className="text-xs text-muted-foreground">{item.symbol} · {item.exchange ?? marketName(item.market)}</p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="text-base font-semibold tabular-nums">{marketMoney(item.close_price, item.market)}</p>
          <p className="text-xs text-muted-foreground">기준일 종가</p>
        </div>
      </div>
      <div className="flex gap-2 flex-wrap text-xs">
        <span className="rounded-md bg-muted px-2 py-1">{item.pattern.breakout_date} 첫 상향 돌파 · {elapsed(item.pattern.sessions_since_breakout)}</span>
        {item.weekly_status === 'new' && <span className="rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-2 py-1">전주 대비 신규 선정</span>}
        {item.weekly_status === 'continuing' && <span className="rounded-md bg-muted px-2 py-1">전주에도 선정</span>}
        {item.is_archived && <span className="rounded-md bg-muted px-2 py-1">보관 기록</span>}
      </div>
      <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/40 p-3 text-sm">
        <div><p className="text-xs text-muted-foreground mb-1">고점 → 저점 하락률</p><p className="font-medium tabular-nums">{percent(item.pattern.decline_percent)}</p></div>
        <div><p className="text-xs text-muted-foreground mb-1">기준일 90일선 이격</p><p className="font-medium tabular-nums">{percent(item.ma90_distance)}</p></div>
      </div>
      <div className="rounded-lg border p-3 space-y-2 text-xs leading-relaxed" aria-label="선정 근거">
        <p className="font-medium">고점 → 저점 → 90일선 첫 돌파</p>
        <p>고점 {item.pattern.peak_date} · {marketMoney(item.pattern.peak_price, item.market)} ({item.pattern.peak_sessions}거래일 최고 종가)</p>
        <p>저점 {item.pattern.low_date} · {marketMoney(item.pattern.low_price, item.market)}</p>
        <p>저점 이후 {item.pattern.sessions_since_low}거래일 만에 첫 돌파</p>
        <p>돌파일 종가 {marketMoney(item.pattern.breakout_price, item.market)} · 당시 90일선 {marketMoney(item.pattern.breakout_ma90, item.market)}</p>
        <p>돌파 당시 90일선 이격 {percent(item.pattern.breakout_distance)} · 돌파 후 등락 {percent(item.pattern.change_since_breakout)}</p>
        <p>기준일 90일선 {marketMoney(item.pattern.ma90, item.market)}</p>
        {item.pattern.peak_sessions < 252 && (
          <p className="text-muted-foreground">252거래일보다 짧은 이력에서도 30% 이상 하락을 확인했습니다.</p>
        )}
      </div>
      <div className="border-t pt-3 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>20일 평균 거래대금 {marketMoney(item.average_turnover, item.market, true)}</span>
        <span>20일 일변동성 {item.daily_volatility.toFixed(2)}%</span>
      </div>
      <div className="flex justify-between items-center gap-3">
        <a className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs hover:bg-accent" href={getNaverChartUrl(item)} target="_blank" rel="noopener noreferrer"><BarChart3 className="size-3.5" />차트</a>
        {!item.is_archived && <Link href={`/signals/${item.market === 'KR' ? 'kr/' : ''}${item.stock_id}`} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">상세 분석<ArrowUpRight className="size-3.5" /></Link>}
      </div>
    </article>
  );
}

function SignalList({ items }: { items: WeeklyPick[] }) {
  const groups = [
    { label: '이번 주 추천', items: items.filter(item => item.rank !== null) },
    { label: '최근 5거래일의 다른 첫 돌파', items: items.filter(item => item.rank === null && item.pattern.sessions_since_breakout < 5) },
    { label: '이전 첫 돌파 · 5~19거래일 경과', items: items.filter(item => item.pattern.sessions_since_breakout >= 5) },
  ];
  return groups.map(group => group.items.length > 0 && (
    <section key={group.label} className="space-y-3">
      <h2 className="font-semibold">{group.label} <span className="text-muted-foreground text-sm">{group.items.length}종목</span></h2>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {group.items.map(item => item.rank !== null ? <Pick key={item.stock_id} item={item} /> : (
          <details key={item.stock_id} className="space-panel self-start">
            <summary className="cursor-pointer p-4 text-sm">
              <span className="font-medium">{item.name} · {item.symbol}</span>
              <span className="mt-2 block text-xs text-muted-foreground">{item.pattern.breakout_date} · {elapsed(item.pattern.sessions_since_breakout)}</span>
              <span className="mt-1 block text-xs tabular-nums">돌파 후 {percent(item.pattern.change_since_breakout)} · 90일선 이격 {percent(item.ma90_distance)}</span>
            </summary>
            <Pick item={item} />
          </details>
        ))}
      </div>
    </section>
  ));
}

export default function MarketRecommendations({ market }: { market: Market }) {
  const [selectedWeek, setSelectedWeek] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const weeks = useQuery({ queryKey: ['recommendation-weeks', 'ma90-first-breakout-v3', market], queryFn: async () => {
    const response = await stockApi.getRecommendationWeeks(market);
    if (market === 'KR' && response.market !== market) throw new Error('한국 주간 추천 API가 준비되지 않았습니다.');
    if (response.weeks.some(week => week.methodology !== 'ma90-first-breakout-v3')) throw new Error('새 주간 추천 API가 준비되지 않았습니다.');
    return response;
  }, refetchInterval: 60000 });
  const week = selectedWeek || weeks.data?.weeks[0]?.week_end || '';
  const result = useQuery({ queryKey: ['weekly-recommendations', 'ma90-first-breakout-v3', market, week, search], enabled: !!week,
    queryFn: () => stockApi.getRecommendations({ market, week_end: week, search, include_history: true }), refetchInterval: 60000 });
  useEffect(() => { const timer = setTimeout(() => setSearch(searchInput.trim()), 250); return () => clearTimeout(timer); }, [searchInput]);
  const report = result.data?.report;
  const failed = weeks.error || result.error;
  const loading = weeks.isLoading || (!!week && result.isLoading);
  return (
    <AppLayout market={market}>
      <div className="space-y-6">
        <div className="space-y-2">
          <h1 className="space-page-title flex gap-2 items-center"><Star className="size-5" />{marketName(market)} 주간 추천</h1>
          <p className="text-sm text-muted-foreground">고점에서 30% 이상 하락한 뒤 저점 이후 처음으로 90일선을 상향 돌파한 종목을 최근 20거래일까지 보여줍니다.</p>
          <p className="text-sm text-muted-foreground">최근 5거래일에 돌파하고 기준일 종가가 90일선 ±3% 이내인 종목 중 최대 10개를 주간 추천으로 선정합니다.</p>
        </div>
        <div className="space-panel p-4 space-y-4">
          <div className="flex flex-wrap gap-3 items-center">
            <label className="text-sm font-medium flex items-center gap-2"><CalendarDays className="size-4" />추천 주
              <select aria-label="추천 주" className="bg-background border rounded-md px-3 py-2 text-sm max-w-full" value={week} onChange={e => setSelectedWeek(e.target.value)} disabled={!weeks.data?.weeks.length}>
                {!week && <option value="">발행 대기 중</option>}
                {weeks.data?.weeks.map((r, index) => <option key={r.week_end} value={r.week_end}>{r.week_start} 주{index === 0 ? ' (최신)' : ''}</option>)}
              </select>
            </label>
            {selectedWeek && <Button variant="ghost" size="sm" onClick={() => setSelectedWeek('')}>최신 추천</Button>}
            <Input aria-label="추천 종목 검색" placeholder="종목명 또는 티커 검색" className="w-full sm:w-60" value={searchInput} onChange={e => setSearchInput(e.target.value)} />
          </div>
          {report && <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[['20거래일 내 상향 돌파', report.breakout_count], ['30% 하락 후 첫 돌파', report.candidate_count], ['최근 5거래일 · ±3% 이내', report.near_count], ['이번 주 선정', report.selected_count]].map(([label, value]) => <div key={label} className="rounded-lg bg-muted/50 p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold text-xl mt-1 tabular-nums">{value}<span className="text-xs font-normal ml-1">종목</span></p></div>)}
            </div>
            <div className="text-xs text-muted-foreground space-y-1 leading-relaxed">
              <p>가격·신호 기준일 {report.week_end} · 발행 {new Date(`${report.published_at}Z`).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} (한국)</p>
              <p>전체 등록 {report.target_count}개 · 이력 부족으로 판정 보류 {report.insufficient_count}개 · 일봉 누락 {report.missing_count}개 · 가격 검증 제외 {report.invalid_count}개 · 정밀도 대기 {report.unverified_count}개</p>
              {report.previous_week_end ? <p>전주 대비 신규는 {report.previous_week_end} 기준 추천 목록과 비교합니다.</p> : <p>같은 선정 기준의 전주 발행 기록이 없어 신규·유지 구분을 표시하지 않습니다.</p>}
              {!!result.data?.hidden_count && <p>내 제외·에러·삭제 태그에 따라 {result.data.hidden_count}개를 숨겼습니다. 저장된 순위는 유지됩니다.</p>}
            </div>
          </>}
          {weeks.data?.history_preparation && !report && <p className="text-sm text-muted-foreground">돌파 전 고점을 확인하기 위한 과거 일봉을 준비하고 있습니다. 수집과 재검증이 끝나면 표시됩니다.</p>}
          {weeks.data && weeks.data.weeks[0]?.week_end !== weeks.data.expected_week_end && <p className="text-sm text-amber-600 dark:text-amber-400">{weeks.data.expected_week_end} 기준 추천은 수집과 검증 완료 후 발행됩니다.</p>}
        </div>
        <details className="space-panel p-4 text-sm">
          <summary className="font-medium cursor-pointer">선정 기준과 순위는 어떻게 정하나요?</summary>
          <div className="pt-3 space-y-2 text-muted-foreground leading-relaxed">
            <p>기준일을 포함해 최근 20거래일 중 전날 종가가 전날 90일선 아래이고 당일 종가가 당일 90일선 위인 날을 찾습니다. 선과 같은 가격은 돌파로 세지 않습니다.</p>
            <p>돌파일까지 최근 252거래일의 최고 종가와 그 이후의 최저 종가를 비교합니다. 고점에서 저점까지 30% 이상 하락한 이력이 있으면 돌파일에 하락폭이 줄어도 됩니다.</p>
            <p>저점부터 돌파 전날까지 종가가 해당일의 90일선을 한 번도 넘지 않아야 합니다. 같은 저점 이후 여러 번 돌파했다면 첫 돌파만 인정합니다. 90일선이 하락 중이어도 포함합니다.</p>
            <p>첫 돌파 기록은 이후 주가가 90일선에서 멀어져도 남습니다. 주간 추천에만 최근 5거래일과 기준일 90일선 ±3% 조건을 적용합니다. 경과일은 돌파일을 0일로 계산합니다.</p>
            <p>최소 95거래일의 확정 일봉과 저점부터의 90일선이 필요합니다. 110거래일 미만이면 돌파를 확인할 수 있는 기간만 검사합니다. 고점 확인 기간이 252거래일보다 짧아도 확보한 종가로 하락폭과 첫 돌파를 모두 확인할 수 있으면 포함합니다.</p>
            <p>돌파일이 최근인 순서로 정렬하고, 같은 날에는 20일 평균 거래대금이 큰 종목을 우선합니다. 거래대금도 같으면 종목 코드순입니다. 추천 순위 밖의 종목도 첫 돌파 기록에서 조회할 수 있습니다.</p>
            <p>일변동성은 최근 20거래일 종가 등락률의 표준편차입니다. 원본 종가로 계산한 기술적 후보이며, 순위는 예상 수익률이나 성공 확률을 뜻하지 않습니다. 차트와 상세 분석은 현재 데이터를 엽니다.</p>
          </div>
        </details>
        {loading ? <div className="py-16 text-center text-muted-foreground text-sm">주간 추천을 불러오는 중...</div> : failed ? <div className="rounded-xl border p-8 text-center space-y-3"><p>주간 추천을 불러오지 못했습니다.</p><Button variant="outline" onClick={() => { weeks.refetch(); result.refetch(); }}>다시 시도</Button></div> : result.data?.items.length ? <SignalList items={result.data.items} /> : <div className="rounded-xl border p-8 text-center space-y-2"><p className="font-medium">{search ? '검색 결과가 없습니다' : !report ? '첫 주간 추천 발행을 기다리고 있습니다' : report.candidate_count === 0 ? '최근 20거래일에 조건을 충족한 첫 돌파가 없습니다' : '내 필터에 따라 표시할 종목이 없습니다'}</p><p className="text-sm text-muted-foreground">{!report ? '완료된 주의 가격과 시그널을 검증한 뒤 자동으로 표시합니다.' : '다른 주를 선택하거나 검색 조건을 확인해주세요.'}</p></div>}
      </div>
    </AppLayout>
  );
}
