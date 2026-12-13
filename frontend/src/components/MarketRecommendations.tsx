'use client';

import { marketName, marketMoney, type Market } from '@/lib/market';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, BarChart3, CalendarDays, Check, Star } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { stockApi, WeeklyPick } from '@/lib/api';
import { getNaverChartUrl } from '@/lib/naverStock';

const percent = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;

function Pick({ item }: { item: WeeklyPick }) {
  return (
    <article className="space-panel p-4 sm:p-5 space-y-4" aria-label={`${item.rank}위 ${item.name}`}>
      <div className="flex justify-between items-start gap-3">
        <div className="flex gap-3 min-w-0">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted font-semibold tabular-nums">{item.rank}</span>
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
        <span className="rounded-md bg-muted px-2 py-1">매수 신호 {item.signal_count}종류</span>
        {item.weekly_status === 'new' && <span className="rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-2 py-1">전주 대비 신규 선정</span>}
        {item.weekly_status === 'continuing' && <span className="rounded-md bg-muted px-2 py-1">전주에도 선정</span>}
        {item.is_archived && <span className="rounded-md bg-muted px-2 py-1">보관 기록</span>}
      </div>
      <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/40 p-3 text-sm">
        <div><p className="text-xs text-muted-foreground mb-1">200일선 이격</p><p className="font-medium tabular-nums">{percent(item.ma200_distance)}</p></div>
        <div><p className="text-xs text-muted-foreground mb-1">90일선 이격</p><p className="font-medium tabular-nums">{percent(item.ma90_distance)}</p></div>
      </div>
      <div className="rounded-lg border p-3 space-y-2 text-xs leading-relaxed" aria-label="필수 패턴 검증">
        <p className="font-medium">하락 → 회복·안착 → 조정 → 횡보</p>
        <p>고점 {item.pattern.peak_date} · {marketMoney(item.pattern.peak_price, item.market)} → 저점 {item.pattern.low_date} · {marketMoney(item.pattern.low_price, item.market)}</p>
        <p>이전 하락 <strong>{percent(item.pattern.decline_percent)}</strong> · 저점 대비 현재 <strong>{percent(item.pattern.rebound_percent)}</strong></p>
        <p>200일선 위 20거래일 연속 · {item.pattern.recovery_start} ~ {item.pattern.recovery_end}</p>
        <p>회복 후 고점 대비 조정 {percent(item.pattern.pullback_percent)} · 고점 {item.pattern.pullback_peak_date}</p>
        <p>횡보 {item.pattern.consolidation_start} ~ {item.pattern.consolidation_end} · 90일선 ±3% 안 {item.pattern.near_sessions}/10일</p>
        <p>10일 종가 범위 {item.pattern.range_percent.toFixed(2)}% · 시작 대비 {percent(item.pattern.drift_percent)}</p>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">선정 근거 · 최근 5거래일</p>
        {item.signals.map(signal => <div className="flex items-start justify-between gap-3 text-sm" key={signal.strategy}>
          <span className="flex items-start gap-1.5"><Check className="size-3.5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />{signal.label}</span>
          <span className="text-xs text-muted-foreground shrink-0 tabular-nums">{signal.date}</span>
        </div>)}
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

export default function MarketRecommendations({ market }: { market: Market }) {
  const [selectedWeek, setSelectedWeek] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const weeks = useQuery({ queryKey: ['recommendation-weeks', 'pattern-v2', market], queryFn: async () => {
    const response = await stockApi.getRecommendationWeeks(market);
    if (market === 'KR' && response.market !== market) throw new Error('한국 주간 추천 API가 준비되지 않았습니다.');
    return response;
  }, refetchInterval: 60000 });
  const week = selectedWeek || weeks.data?.weeks[0]?.week_end || '';
  const result = useQuery({ queryKey: ['weekly-recommendations', 'pattern-v2', market, week, search], enabled: !!week,
    queryFn: () => stockApi.getRecommendations({ market, week_end: week, search }), refetchInterval: 60000 });
  useEffect(() => { const timer = setTimeout(() => setSearch(searchInput.trim()), 250); return () => clearTimeout(timer); }, [searchInput]);
  const report = result.data?.report;
  const failed = weeks.error || result.error;
  const loading = weeks.isLoading || (!!week && result.isLoading);
  return (
    <AppLayout market={market}>
      <div className="space-y-6">
        <div className="space-y-2">
          <h1 className="space-page-title flex gap-2 items-center"><Star className="size-5" />{marketName(market)} 주간 추천</h1>
          <p className="text-sm text-muted-foreground">30% 이상 하락 후 200일선 위에 안착했다가, 90일선 근처에서 횡보하는 {marketName(market)} 종목을 찾습니다. 같은 저점 대비 현재 20% 이상 상승해야 합니다.</p>
          <p className="text-sm text-muted-foreground">필수 패턴과 최근 5거래일 매수 신호를 모두 갖춘 종목을 최대 10개 선정합니다. 매주 마지막 거래일의 수집·검증 완료 후 발행하고 기록을 보관합니다.</p>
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
              {[['90일선 근처 횡보', report.sideways_count], ['필수 패턴 충족', report.pattern_count], ['매수 신호 보유', report.candidate_count], ['이번 주 선정', report.selected_count]].map(([label, value]) => <div key={label} className="rounded-lg bg-muted/50 p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold text-xl mt-1 tabular-nums">{value}<span className="text-xs font-normal ml-1">종목</span></p></div>)}
            </div>
            <div className="text-xs text-muted-foreground space-y-1 leading-relaxed">
              <p>가격·신호 기준일 {report.week_end} · 발행 {new Date(`${report.published_at}Z`).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} (한국)</p>
              <p>전체 등록 {report.target_count}개 · 횡보 후보 중 451일 이력 부족 {report.insufficient_count}개 · 일봉 누락 {report.missing_count}개 · 가격 검증 제외 {report.invalid_count}개 · 정밀도 대기 {report.unverified_count}개</p>
              {report.previous_week_end ? <p>전주 대비 신규는 {report.previous_week_end} 기준 추천 목록과 비교합니다.</p> : <p>같은 패턴 기준의 전주 발행 기록이 없어 신규·유지 구분을 표시하지 않습니다.</p>}
              {!!result.data?.hidden_count && <p>내 제외·에러·삭제 태그에 따라 {result.data.hidden_count}개를 숨겼습니다. 저장된 순위는 유지됩니다.</p>}
            </div>
          </>}
          {weeks.data?.history_preparation && !report && <p className="text-sm text-muted-foreground">패턴 검증에 필요한 과거 일봉을 준비하고 있습니다. 수집과 재검증이 끝나면 표시됩니다.</p>}
          {weeks.data && weeks.data.weeks[0]?.week_end !== weeks.data.expected_week_end && <p className="text-sm text-amber-600 dark:text-amber-400">{weeks.data.expected_week_end} 기준 추천은 수집과 검증 완료 후 발행됩니다.</p>}
        </div>
        <details className="space-panel p-4 text-sm">
          <summary className="font-medium cursor-pointer">선정 기준과 순위는 어떻게 정하나요?</summary>
          <div className="pt-3 space-y-2 text-muted-foreground leading-relaxed">
            <p>최근 252거래일 안에서 고점 대비 30% 이상 하락하고 저점이 당시 200일선 아래였는지 확인합니다. 같은 하락 구간의 최저 종가보다 현재 종가가 20% 이상 높아야 합니다.</p>
            <p>저점 이후 당시 200일선 위에 종가가 20거래일 연속 유지된 구간이 있어야 합니다. 그 구간 이후의 고점에서 조정을 받고 최근 10거래일 동안 횡보해야 합니다.</p>
            <p>현재 종가는 90일선 ±3% 이내이고, 최근 10거래일 중 8일 이상 당시 90일선 ±3% 안에 있어야 합니다. 10일 최고·최저 종가 범위는 최저 종가 대비 8% 이내, 시작 종가 대비 현재 등락은 ±3% 이내입니다.</p>
            <p>패턴 통과 후 최근 5거래일의 20/60일 골든크로스·90일선 상향 돌파·하락 추세선 돌파 중 하나 이상을 확인합니다. 신호 종류 수 → 최근 신호일 → 20일 평균 거래대금 → 티커 순으로 최대 10개를 선정합니다. 조건 미달 종목으로 채우지 않습니다.</p>
            <p>모든 가격 판정은 확정 종가 기준입니다. 과거 시점의 이동평균선 계산을 포함해 451거래일을 검증하며, 이전 기준의 추천 기록과 구분해 보관합니다.</p>
            <p>일변동성은 최근 20거래일 종가 등락률의 표준편차입니다. 원본 종가로 계산한 기술적 후보이며, 순위는 예상 수익률이나 성공 확률을 뜻하지 않습니다. 차트와 상세 분석은 현재 데이터를 엽니다.</p>
          </div>
        </details>
        {loading ? <div className="py-16 text-center text-muted-foreground text-sm">주간 추천을 불러오는 중...</div> : failed ? <div className="rounded-xl border p-8 text-center space-y-3"><p>주간 추천을 불러오지 못했습니다.</p><Button variant="outline" onClick={() => { weeks.refetch(); result.refetch(); }}>다시 시도</Button></div> : result.data?.items.length ? <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">{result.data.items.map(item => <Pick key={item.stock_id} item={item} />)}</div> : <div className="rounded-xl border p-8 text-center space-y-2"><p className="font-medium">{search ? '검색 결과가 없습니다' : !report ? '첫 주간 추천 발행을 기다리고 있습니다' : report.selected_count === 0 ? '이번 주 모든 조건을 충족하는 종목이 없습니다' : '내 필터에 따라 표시할 종목이 없습니다'}</p><p className="text-sm text-muted-foreground">{!report ? '완료된 주의 가격과 시그널을 검증한 뒤 자동으로 표시합니다.' : '다른 주를 선택하거나 검색 조건을 확인해주세요.'}</p></div>}
      </div>
    </AppLayout>
  );
}
