'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, BarChart3, CalendarDays, Check, Star } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import { Button } from '@/components/ui/button';
import { stockApi, WeeklyPick } from '@/lib/api';
import { getNaverChartUrl } from '@/lib/naverStock';

const percent = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;
const dollars = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value);
const turnover = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 }).format(value);

function Pick({ item }: { item: WeeklyPick }) {
  return (
    <article className="rounded-xl border bg-card p-4 sm:p-5 space-y-4" aria-label={`${item.rank}위 ${item.name}`}>
      <div className="flex justify-between items-start gap-3">
        <div className="flex gap-3 min-w-0">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted font-semibold tabular-nums">{item.rank}</span>
          <div className="min-w-0 space-y-1">
            {item.is_archived ? <h3 className="font-semibold">{item.name}</h3> : <h3 className="font-semibold"><Link className="hover:underline" href={`/signals/${item.stock_id}`}>{item.name}</Link></h3>}
            <p className="text-xs text-muted-foreground">{item.symbol} · {item.exchange ?? '미국'}</p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="text-base font-semibold tabular-nums">{dollars(item.close_price)}</p>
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
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">선정 근거 · 최근 5거래일</p>
        {item.signals.map(signal => <div className="flex items-start justify-between gap-3 text-sm" key={signal.strategy}>
          <span className="flex items-start gap-1.5"><Check className="size-3.5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />{signal.label}</span>
          <span className="text-xs text-muted-foreground shrink-0 tabular-nums">{signal.date}</span>
        </div>)}
      </div>
      <div className="border-t pt-3 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>20일 평균 거래대금 {turnover(item.average_turnover)}</span>
        <span>20일 일변동성 {item.daily_volatility.toFixed(2)}%</span>
      </div>
      <div className="flex justify-between items-center gap-3">
        <a className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs hover:bg-accent" href={getNaverChartUrl(item)} target="_blank" rel="noopener noreferrer"><BarChart3 className="size-3.5" />차트</a>
        {!item.is_archived && <Link href={`/signals/${item.stock_id}`} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">상세 분석<ArrowUpRight className="size-3.5" /></Link>}
      </div>
    </article>
  );
}

export default function RecommendationsPage() {
  const [selectedWeek, setSelectedWeek] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const weeks = useQuery({ queryKey: ['recommendation-weeks'], queryFn: stockApi.getRecommendationWeeks, refetchInterval: 60000 });
  const week = selectedWeek || weeks.data?.weeks[0]?.week_end || '';
  const result = useQuery({ queryKey: ['weekly-recommendations', week, search], enabled: !!week,
    queryFn: () => stockApi.getRecommendations({ week_end: week, search }), refetchInterval: 60000 });
  useEffect(() => { const timer = setTimeout(() => setSearch(searchInput.trim()), 250); return () => clearTimeout(timer); }, [searchInput]);
  const report = result.data?.report;
  const failed = weeks.error || result.error;
  const loading = weeks.isLoading || (!!week && result.isLoading);
  return (
    <AppLayout>
      <div className="p-4 lg:p-6 max-w-7xl space-y-5">
        <div className="space-y-2">
          <h2 className="text-xl font-bold flex gap-2 items-center"><Star className="size-5" />주간 종목추천</h2>
          <p className="text-sm text-muted-foreground">200일선과 90일선 각각 ±2% 이내이면서, 최근 5거래일에 매수 신호가 발생한 미국 종목을 최대 10개 선정합니다.</p>
          <p className="text-sm text-muted-foreground">매주 마지막 거래일의 수집·분석 완료 후 다음 주 목록을 발행합니다. 발행한 순위와 근거는 그대로 보관합니다.</p>
        </div>
        <div className="rounded-xl border bg-card p-4 space-y-4">
          <div className="flex flex-wrap gap-3 items-center">
            <label className="text-sm font-medium flex items-center gap-2"><CalendarDays className="size-4" />추천 주
              <select aria-label="추천 주" className="bg-background border rounded-md px-3 py-2 text-sm max-w-full" value={week} onChange={e => setSelectedWeek(e.target.value)} disabled={!weeks.data?.weeks.length}>
                {!week && <option value="">발행 대기 중</option>}
                {weeks.data?.weeks.map((r, index) => <option key={r.week_end} value={r.week_end}>{r.week_start} 주{index === 0 ? ' (최신)' : ''}</option>)}
              </select>
            </label>
            {selectedWeek && <Button variant="ghost" size="sm" onClick={() => setSelectedWeek('')}>최신 추천</Button>}
            <input aria-label="추천 종목 검색" placeholder="종목명 또는 티커 검색" className="bg-background border rounded-md px-3 py-2 text-sm w-full sm:w-60" value={searchInput} onChange={e => setSearchInput(e.target.value)} />
          </div>
          {report && <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[['가격 검증', report.evaluated_count.toLocaleString()], ['200/90일 충족', report.proximity_count], ['매수 신호 보유', report.candidate_count], ['이번 주 선정', report.selected_count]].map(([label, value]) => <div key={label} className="rounded-lg bg-muted/50 p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold text-xl mt-1 tabular-nums">{value}<span className="text-xs font-normal ml-1">종목</span></p></div>)}
            </div>
            <div className="text-xs text-muted-foreground space-y-1 leading-relaxed">
              <p>가격·신호 기준일 {report.week_end} · 발행 {new Date(`${report.published_at}Z`).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} (한국)</p>
              <p>정밀도 검증 대기 {report.unverified_count}개 · 200일 이력 부족 {report.insufficient_count}개 · 일봉 누락 {report.missing_count}개 · 추가 검증 제외 {report.invalid_count}개</p>
              {report.previous_week_end ? <p>전주 대비 신규는 {report.previous_week_end} 기준 추천 목록과 비교합니다.</p> : <p>비교할 전주 발행 기록이 없어 이번 주는 신규·유지 구분을 표시하지 않습니다.</p>}
              {!!result.data?.hidden_count && <p>내 제외·에러·삭제 태그에 따라 {result.data.hidden_count}개를 숨겼습니다. 저장된 순위는 유지됩니다.</p>}
            </div>
          </>}
          {weeks.data && weeks.data.weeks[0]?.week_end !== weeks.data.expected_week_end && <p className="text-sm text-amber-600 dark:text-amber-400">{weeks.data.expected_week_end} 기준 추천은 수집과 검증 완료 후 발행됩니다.</p>}
        </div>
        <details className="rounded-xl border bg-card p-4 text-sm">
          <summary className="font-medium cursor-pointer">선정 기준과 순위는 어떻게 정하나요?</summary>
          <div className="pt-3 space-y-2 text-muted-foreground leading-relaxed">
            <p>기준일의 종가가 200일선·90일선 각각 ±2% 이내인 종목에서 20/60일 골든크로스, 90일선 상향 돌파, 하락 추세선 돌파를 확인합니다. 돌파 임박·도지 신호는 선정 근거로 사용하지 않습니다.</p>
            <p>순서는 매수 신호 종류 수 → 가장 최근 신호일 → 20일 평균 거래대금 순입니다. 모두 같으면 티커 순으로 정합니다. 같은 종류의 반복 신호는 한 번만 셉니다.</p>
            <p>기준일까지의 확정 일봉만 사용합니다. 조건에 맞는 종목이 적으면 10개를 채우지 않습니다. 이력·가격·거래량 검증에 실패한 종목은 제외합니다.</p>
            <p>일변동성은 최근 20거래일 종가 등락률의 표준편차입니다. 원본 종가로 계산한 기술적 후보이며, 순위는 예상 수익률이나 성공 확률을 뜻하지 않습니다. 차트와 상세 분석은 현재 데이터를 엽니다.</p>
          </div>
        </details>
        {loading ? <div className="py-16 text-center text-muted-foreground text-sm">주간 추천을 불러오는 중...</div> : failed ? <div className="rounded-xl border p-8 text-center space-y-3"><p>주간 추천을 불러오지 못했습니다.</p><Button variant="outline" onClick={() => { weeks.refetch(); result.refetch(); }}>다시 시도</Button></div> : result.data?.items.length ? <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">{result.data.items.map(item => <Pick key={item.stock_id} item={item} />)}</div> : <div className="rounded-xl border p-8 text-center space-y-2"><p className="font-medium">{search ? '검색 결과가 없습니다' : !report ? '첫 주간 추천 발행을 기다리고 있습니다' : report.selected_count === 0 ? '이번 주 모든 조건을 충족하는 종목이 없습니다' : '내 필터에 따라 표시할 종목이 없습니다'}</p><p className="text-sm text-muted-foreground">{!report ? '완료된 주의 가격과 시그널을 검증한 뒤 자동으로 표시합니다.' : '다른 주를 선택하거나 검색 조건을 확인해주세요.'}</p></div>}
      </div>
    </AppLayout>
  );
}
